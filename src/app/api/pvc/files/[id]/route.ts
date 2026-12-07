import { NextResponse } from "next/server";
import { readFile } from "fs/promises";
import path from "path";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canReadPvcActivity, isAdmin } from "@/lib/authz";
import { resolvePvcStoragePath, deletePvcFile } from "@/lib/pvc/uploads";

/**
 * Download a PVC evidence file by id, with ACL gating: caller must be allowed to read the
 * parent activity. Disk reads are scoped to PVC_UPLOAD_DIR via resolvePvcStoragePath, which
 * blocks any "../" traversal in the stored value.
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;

  const file = await prisma.pvcActivityFile.findUnique({
    where: { id },
    select: { id: true, activityId: true, originalName: true, storagePath: true, mimeType: true },
  });
  if (!file) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const access = await canReadPvcActivity(session.user, file.activityId);
  if (!access.found) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!access.allowed) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const absolute = resolvePvcStoragePath(file.storagePath);
  if (!absolute) return NextResponse.json({ error: "Unsupported attachment source" }, { status: 400 });

  const buffer = await readFile(absolute).catch(() => null);
  if (!buffer) return NextResponse.json({ error: "File is missing on server" }, { status: 404 });

  const safeName = path.basename(file.originalName).replace(/[^\x20-\x7E]+/g, "_") || "download";
  return new NextResponse(buffer, {
    status: 200,
    headers: {
      "Content-Type": file.mimeType || "application/octet-stream",
      "Content-Disposition": `attachment; filename="${safeName}"; filename*=UTF-8''${encodeURIComponent(file.originalName)}`,
      "Cache-Control": "private, no-store",
    },
  });
}

/**
 * Remove a single evidence file. Allowed for app admin, PVC admin/board, or the submitter when
 * the parent activity is still pending. Deletes both the DB row and the disk blob.
 */
export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;

  const file = await prisma.pvcActivityFile.findUnique({
    where: { id },
    select: {
      id: true,
      storagePath: true,
      activity: { select: { submittedById: true, status: true } },
    },
  });
  if (!file || !file.activity) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const isAppAdmin = isAdmin(session.user);
  const isPvcAdmin = session.user.pvcRole === "admin" || session.user.pvcRole === "board";
  const isOwnerWhilePending =
    file.activity.submittedById === session.user.id && file.activity.status === "pending";
  if (!isAppAdmin && !isPvcAdmin && !isOwnerWhilePending) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  await prisma.pvcActivityFile.delete({ where: { id } });
  await deletePvcFile(file.storagePath);
  return NextResponse.json({ success: true });
}