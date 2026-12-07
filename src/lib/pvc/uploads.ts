import path from "path";
import { mkdir, writeFile, unlink } from "fs/promises";
import crypto from "crypto";

/** Hard cap per file. Matches the task attachments cap so nothing in the system gets surprised. */
export const PVC_MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/** Maximum number of files per activity submission/resubmission. */
export const PVC_MAX_FILES_PER_SUBMISSION = 8;

/** Conservative allowlist for evidence — PDFs, common Office, and common images. */
export const PVC_ALLOWED_TYPES = new Set<string>([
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

/** Disk root for PVC uploads. Honors PVC_UPLOAD_DIR (set in production compose) or falls back. */
export function pvcUploadRoot(): string {
  const fromEnv = process.env.PVC_UPLOAD_DIR;
  if (fromEnv && fromEnv.trim().length > 0) return fromEnv;
  return path.join(process.cwd(), "uploads", "pvc");
}

/** Build a safe stored filename — random prefix + sanitized base + clamped extension. */
export function safePvcFileName(originalName: string): string {
  const parsed = path.parse(originalName);
  const base = parsed.name.replace(/[^a-zA-Z0-9._-]+/g, "-").slice(0, 80) || "file";
  const ext = parsed.ext.replace(/[^a-zA-Z0-9.]/g, "").slice(0, 16).toLowerCase();
  return `${Date.now()}-${crypto.randomUUID()}-${base}${ext}`;
}

/**
 * Resolve a stored relative path (`PvcActivityFile.storagePath`) back to its absolute disk path,
 * scoped under the configured root. Returns null if the path tries to escape the root.
 */
export function resolvePvcStoragePath(storagePath: string): string | null {
  if (!storagePath) return null;
  const root = pvcUploadRoot();
  const absolute = path.resolve(root, storagePath);
  // Containment check — protects against ".." path traversal in stored values.
  const normalizedRoot = path.resolve(root) + path.sep;
  if (!absolute.startsWith(normalizedRoot) && absolute !== path.resolve(root)) {
    return null;
  }
  return absolute;
}

/** Persist a single uploaded blob and return its stored relative path. */
export async function persistPvcFile(file: File): Promise<{ storagePath: string }> {
  const root = pvcUploadRoot();
  await mkdir(root, { recursive: true });
  const filename = safePvcFileName(file.name);
  const buffer = Buffer.from(await file.arrayBuffer());
  await writeFile(path.join(root, filename), buffer);
  return { storagePath: filename };
}

/** Best-effort deletion of a previously-stored file. Never throws. */
export async function deletePvcFile(storagePath: string): Promise<void> {
  const absolute = resolvePvcStoragePath(storagePath);
  if (!absolute) return;
  await unlink(absolute).catch(() => undefined);
}