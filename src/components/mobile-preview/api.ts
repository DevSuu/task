import { SimApiTraceItem, SimUser } from "./types";

const TOKEN_STORAGE_KEY = "utt_native_sim_jwt";
const USER_STORAGE_KEY = "utt_native_sim_user";

export function loadStoredSimAuth(): { token: string | null; user: SimUser | null } {
  if (typeof window === "undefined") return { token: null, user: null };
  try {
    const token = window.localStorage.getItem(TOKEN_STORAGE_KEY);
    const rawUser = window.localStorage.getItem(USER_STORAGE_KEY);
    const user = rawUser ? (JSON.parse(rawUser) as SimUser) : null;
    return { token, user };
  } catch {
    return { token: null, user: null };
  }
}

export function saveStoredSimAuth(token: string | null, user: SimUser | null) {
  if (typeof window === "undefined") return;
  try {
    if (token) window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    else window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    if (user) window.localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
    else window.localStorage.removeItem(USER_STORAGE_KEY);
  } catch {
    // Ignore storage quota errors
  }
}

export async function simRequest<T = unknown>(
  path: string,
  options: {
    method?: string;
    token?: string | null;
    body?: unknown;
    onTrace?: (trace: SimApiTraceItem) => void;
  } = {}
): Promise<T> {
  const method = (options.method || "GET").toUpperCase();
  const started = performance.now();
  const headers: Record<string, string> = {};
  if (options.token) headers["Authorization"] = `Bearer ${options.token}`;
  let payload: string | undefined;
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(options.body);
  }

  const res = await fetch(path, {
    method,
    headers,
    body: payload,
    credentials: "omit",
  });

  const elapsed = Math.round(performance.now() - started);
  options.onTrace?.({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    method,
    path,
    status: res.status,
    ms: elapsed,
    at: new Date().toLocaleTimeString("vi-VN", { hour12: false }),
  });

  const text = await res.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = text;
  }

  if (!res.ok) {
    const errObj = parsed as { error?: string; message?: string } | null;
    throw new Error(errObj?.error || errObj?.message || `HTTP ${res.status}`);
  }

  return parsed as T;
}

export async function simUploadMultipart<T = unknown>(
  path: string,
  formData: FormData,
  token: string | null,
  onTrace?: (trace: SimApiTraceItem) => void
): Promise<T> {
  const started = performance.now();
  const headers: Record<string, string> = {};
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const res = await fetch(path, {
    method: "POST",
    headers,
    body: formData,
    credentials: "omit",
  });

  const elapsed = Math.round(performance.now() - started);
  onTrace?.({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    method: "POST",
    path: `${path} [multipart]`,
    status: res.status,
    ms: elapsed,
    at: new Date().toLocaleTimeString("vi-VN", { hour12: false }),
  });

  const text = await res.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = text;
  }
  if (!res.ok) {
    const errObj = parsed as { error?: string; message?: string } | null;
    throw new Error(errObj?.error || errObj?.message || `HTTP ${res.status}`);
  }
  return parsed as T;
}

export function fmtDate(raw?: string | null): string {
  if (!raw) return "Không hạn";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return "Không hạn";
  return d.toLocaleDateString("vi-VN");
}

export function fmtDateTime(raw?: string | null): string {
  if (!raw) return "Chưa đặt";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return "Chưa đặt";
  return `${d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", hour12: false })} • ${d.toLocaleDateString("vi-VN")}`;
}

export function fmtTimeRange(start?: string | null, end?: string | null): string {
  if (!start || !end) return "";
  const s = new Date(start);
  const e = new Date(end);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return "";
  const tf = { hour: "2-digit", minute: "2-digit", hour12: false } as const;
  return `${s.toLocaleTimeString("vi-VN", tf)} – ${e.toLocaleTimeString("vi-VN", tf)}`;
}

export function stripHtml(raw?: string | null): string {
  if (!raw) return "";
  return raw
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

export function isPrivilegedRole(user: SimUser | null): boolean {
  const r = (user?.role || "").toUpperCase();
  return r === "ADMIN" || r === "LEADER" || r === "DIRECTOR";
}

export function isEquipStaffUser(user: SimUser | null): boolean {
  const r = (user?.equipHubRole || user?.role || "").toLowerCase();
  return ["admin", "lead_technician", "safety_officer", "supporting_staff"].includes(r);
}
