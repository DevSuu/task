import { NextResponse } from "next/server";
import { readFile } from "fs/promises";
import path from "path";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  canReadTask,
  canReadTaskInBoard,
  canReadTaskInCalendar,
} from "@/lib/authz";
import { resolveAttachmentDiskPath } from "../../route";

function contentDisposition(fileName: string) {
  const fallback = path.basename(fileName).replace(/[^\x20-\x7E]+/g, "_") || "download";
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string; attachmentId: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { id, attachmentId } = await params;
    const context = new URL(request.url).searchParams.get("context");
    const access = context === "board"
      ? await canReadTaskInBoard(session.user, id)
      : context === "calendar"
        ? await canReadTaskInCalendar(session.user, id)
        : await canReadTask(session.user, id);
    if (!access.found) return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (!access.allowed) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const attachment = await prisma.attachment.findFirst({
      where: { id: attachmentId, taskId: id },
      select: { fileName: true, fileUrl: true },
    });
    if (!attachment) {
      return NextResponse.json({ error: "Attachment not found" }, { status: 404 });
    }

    const filePath = resolveAttachmentDiskPath(attachment.fileUrl);
    if (!filePath) {
      return NextResponse.json({ error: "Unsupported attachment source" }, { status: 400 });
    }

    const fileBuffer = await readFile(filePath).catch(() => null);
    if (!fileBuffer) {
      return NextResponse.json({ error: "File is missing on server" }, { status: 404 });
    }

    return new NextResponse(fileBuffer, {
      status: 200,
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": contentDisposition(attachment.fileName),
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("Attachment download error:", error);
    return NextResponse.json({ error: "Download failed" }, { status: 500 });
  }
}
