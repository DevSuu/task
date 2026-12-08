export const SIM_TOKEN_KEY = "utt_smart_sim_token";
export const SIM_USER_KEY = "utt_smart_sim_user";
export const SIM_SIGNOUT_KEY = "utt_smart_sim_signed_out";

export interface ApiTrace {
  method: string;
  path: string;
  status: number;
  at: string;
}

/**
 * Call backend endpoints identically to SwiftUI's `APIClient.swift`
 * using `Authorization: Bearer <token>`.
 */
export async function mobileRequest<T>(
  path: string,
  options: {
    method?: "GET" | "POST" | "PATCH" | "DELETE";
    token?: string | null;
    body?: unknown;
    onTrace?: (trace: ApiTrace) => void;
    onUnauthorized?: () => void;
  } = {},
): Promise<T> {
  const method = options.method ?? "GET";
  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  const response = await fetch(path, {
    method,
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    credentials: "include",
  });

  options.onTrace?.({
    method,
    path,
    status: response.status,
    at: new Date().toLocaleTimeString("vi-VN", { hour12: false }),
  });

  if (response.status === 401) {
    options.onUnauthorized?.();
  }

  const text = await response.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = { error: text || `HTTP ${response.status}` };
  }

  if (!response.ok) {
    const errObj = parsed as { error?: string; message?: string } | null;
    throw new Error(errObj?.error || errObj?.message || `Lỗi máy chủ (${response.status})`);
  }

  return parsed as T;
}

/**
 * Extract QR token from either a scanned URL (`https://qr.i4t.pro.vn/qr/<token>`)
 * or a raw token string. Mirrors `QRScannerTabView.swift`.
 */
export function extractQrToken(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  try {
    if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
      const url = new URL(trimmed);
      const parts = url.pathname.split("/").filter(Boolean);
      return parts[parts.length - 1] ?? trimmed;
    }
  } catch {
    // Fall back to raw segment extraction
  }
  const slashParts = trimmed.split("/").filter(Boolean);
  return slashParts[slashParts.length - 1] ?? trimmed;
}

export function formatShortDateTime(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatTimeOnly(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", hour12: false });
}

export function toLocalDateKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
