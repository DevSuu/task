import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logActivity } from "@/lib/activityLogger";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import crypto from "crypto";
import { mkdir, unlink, writeFile } from 'fs/promises';
import path from "path";
import {
  canMutateTask,
  canMutateTaskInBoard,
  canMutateTaskInCalendar,
  canReadTask,
  canReadTaskInBoard,
  canReadTaskInCalendar,
} from "@/lib/authz";

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const ALLOWED_UPLOAD_TYPES = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "image/jpeg",
  "image/png",
  "image/webp",
  "text/plain",
]);

function safeUploadName(originalName: string) {
  const parsed = path.parse(originalName);
  const base = parsed.name.replace(/[^a-zA-Z0-9._-]+/g, "-").slice(0, 80) || "file";
  const ext = parsed.ext.replace(/[^a-zA-Z0-9.]/g, "").slice(0, 16).toLowerCase();
  return `${Date.now()}-${crypto.randomUUID()}-${base}${ext}`;
}

const PRIVATE_UPLOAD_ROOT = path.join(process.cwd(), "uploads", "tasks");
const PRIVATE_UPLOAD_PREFIX = "tasks-private:";

export function resolveAttachmentDiskPath(fileUrl: string) {
  if (fileUrl.startsWith(PRIVATE_UPLOAD_PREFIX)) {
    const fileName = path.basename(fileUrl.slice(PRIVATE_UPLOAD_PREFIX.length));
    if (!fileName) return null;
    return path.join(PRIVATE_UPLOAD_ROOT, fileName);
  }
  if (fileUrl.startsWith("/uploads/")) {
    const relativePath = fileUrl.replace(/^\/+/, "");
    return path.join(process.cwd(), "public", relativePath);
  }
  return null;
}

async function getLegacyAttachmentUploaderId(taskId: string, fileName: string) {
  const activity = await prisma.activity.findFirst({
    where: {
      taskId,
      actionText: `attached file ${fileName}`,
    },
    orderBy: { createdAt: "desc" },
    select: { userId: true },
  });
  return activity?.userId ?? null;
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { id } = await params;
    const context = new URL(request.url).searchParams.get("context");
    const access = context === "board"
      ? await canReadTaskInBoard(session.user, id)
      : context === "calendar"
        ? await canReadTaskInCalendar(session.user, id)
        : await canReadTask(session.user, id);
    if (!access.found) return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (!access.allowed) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const attachments = await prisma.attachment.findMany({
      where: { taskId: id },
      orderBy: { createdAt: "desc" },
      select: { id: true, fileName: true, fileUrl: true, uploaderId: true, createdAt: true },
    });
    const attachmentsWithPermissions = await Promise.all(
      attachments.map(async (attachment) => {
        const uploaderId = attachment.uploaderId ?? await getLegacyAttachmentUploaderId(id, attachment.fileName);
        return {
          ...attachment,
          uploaderId,
          canDelete: uploaderId === session.user.id,
        };
      })
    );

    return NextResponse.json(attachmentsWithPermissions);
  } catch {
    return NextResponse.json({ error: "Fetching attachments failed" }, { status: 500 });
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { id } = await params;
    const context = new URL(request.url).searchParams.get("context");
    const access = context === "board"
      ? await canMutateTaskInBoard(session.user, id)
      : context === "calendar"
        ? await canMutateTaskInCalendar(session.user, id)
        : await canMutateTask(session.user, id);
    if (!access.found) return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (!access.allowed) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const formData = await request.formData();
    const file: File | null = formData.get("file") as unknown as File;

    if (!file) {
      return NextResponse.json({ error: "No file uploaded" }, { status: 400 });
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json({ error: "File is too large" }, { status: 413 });
    }

    if (!file.type || !ALLOWED_UPLOAD_TYPES.has(file.type)) {
      return NextResponse.json({ error: "File type is not allowed" }, { status: 415 });
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    // Save to a private uploads directory outside public/ so the file is only reachable via the ACL-checked download route.
    const uniqueFileName = safeUploadName(file.name);
    await mkdir(PRIVATE_UPLOAD_ROOT, { recursive: true });
    const filePath = path.join(PRIVATE_UPLOAD_ROOT, uniqueFileName);
    await writeFile(filePath, buffer);

    const fileUrl = `${PRIVATE_UPLOAD_PREFIX}${uniqueFileName}`;

    const attachment = await prisma.attachment.create({
      data: {
        fileName: file.name,
        fileUrl: fileUrl,
        taskId: id,
        uploaderId: session.user.id,
      },
    });

    // Also log activity
    await logActivity(id, session.user.id, `attached file ${file.name}`, {
      deliveryMode: "digest",
    });

    return NextResponse.json({ ...attachment, canDelete: true });
  } catch (error) {
    console.error("Upload error:", error);
    return NextResponse.json({ error: "Upload failed" }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { id } = await params;
    const context = new URL(request.url).searchParams.get("context");
    const access = context === "board"
      ? await canMutateTaskInBoard(session.user, id)
      : context === "calendar"
        ? await canMutateTaskInCalendar(session.user, id)
        : await canMutateTask(session.user, id);
    if (!access.found) return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (!access.allowed) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const url = new URL(request.url);
    const attachmentId = url.searchParams.get("attachmentId");
    if (!attachmentId) return NextResponse.json({ error: "Missing attachmentId" }, { status: 400 });

    const attachment = await prisma.attachment.findFirst({
      where: { id: attachmentId, taskId: id },
      select: { id: true, fileName: true, fileUrl: true, uploaderId: true },
    });
    if (!attachment) return NextResponse.json({ error: "Attachment not found" }, { status: 404 });
    const uploaderId = attachment.uploaderId ?? await getLegacyAttachmentUploaderId(id, attachment.fileName);
    if (!uploaderId || uploaderId !== session.user.id) {
      return NextResponse.json({ error: "Only the uploader can delete this attachment" }, { status: 403 });
    }

    await prisma.attachment.delete({ where: { id: attachment.id } });

    const uploadPath = resolveAttachmentDiskPath(attachment.fileUrl);
    if (uploadPath) {
      await unlink(uploadPath).catch(() => undefined);
    }

    await logActivity(id, session.user.id, `deleted attachment ${attachment.fileName}`, {
      deliveryMode: "digest",
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Attachment delete error:", error);
    return NextResponse.json({ error: "Delete failed" }, { status: 500 });
  }
}
