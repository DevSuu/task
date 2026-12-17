import type { VietnamTimeWindow } from "./types";

const VI_TIMEZONE = "Asia/Ho_Chi_Minh";

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

const STT_HOMOPHONES: Array<[RegExp, string]> = [
  [/\bden hang\b/g, "den han"],
  [/\bqua hang\b/g, "qua han"],
  [/\bphong hop chong\b/g, "phong hop trong"],
  [/\bphong chong\b/g, "phong trong"],
  [/\bthiet bi chong\b/g, "thiet bi trong"],
  [/\bmay chong\b/g, "may trong"],
  [/\bkhung gio chong\b/g, "khung gio trong"],
  [/\bcon chong\b/g, "con trong"],
  [/\bdang chong\b/g, "dang trong"],
  [/\bbao cao lai\b/g, "bao cao"],
  [/\bp\.?\s*b\.?\s*(\d{2,4})\b/g, "p$1"],
  [/\bphong\s+be\s+(\d{2,4})\b/g, "phong p$1"],
];

export function stripDiacritics(input: string): string {
  return input
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function normalizeViText(input: string): string {
  let text = stripDiacritics(input).toLowerCase();
  text = text.replace(/[.,;:!?()[\]{}"'`~_\\/|<>+*=@#$%^&–—-]+/g, " ");
  text = text.replace(/\s+/g, " ").trim();
  for (const [pattern, replacement] of STT_HOMOPHONES) {
    text = text.replace(pattern, replacement);
  }
  return text.replace(/\s+/g, " ").trim();
}

export function compactAlnum(input: string): string {
  return normalizeViText(input).replace(/\s+/g, "");
}

const GENERIC_MATCH_STOPWORDS = new Set(["may", "phong", "hop", "thiet", "bi", "thi", "nghiem", "bo", "he", "thong"]);

export function fuzzyMatchScore(candidate: string, rawQuery: string): number {
  const normCand = normalizeViText(candidate);
  const normQuery = normalizeViText(rawQuery);
  if (!normCand || !normQuery) return 0;

  const compactCand = normCand.replace(/\s+/g, "");
  const compactQuery = normQuery.replace(/\s+/g, "");

  if (compactQuery.includes(compactCand) || compactCand.includes(compactQuery)) {
    return 100;
  }

  // Match room/machine codes such as P.302 -> p302 or 302 inside query tokens
  const candCodes = normCand.match(/[a-z]*\d{2,4}[a-z]*/g) || [];
  const queryCodes = normQuery.match(/[a-z]*\d{2,4}[a-z]*/g) || [];
  for (const cc of candCodes) {
    const digitsOnly = cc.replace(/^[a-z]+/, "");
    for (const qc of queryCodes) {
      if (cc === qc || (digitsOnly.length >= 3 && qc.endsWith(digitsOnly))) {
        return 92;
      }
    }
  }

  const candTokens = normCand
    .split(" ")
    .filter((t) => t.length >= 2 && !GENERIC_MATCH_STOPWORDS.has(t));
  const queryTokens = new Set(
    normQuery.split(" ").filter((t) => t.length >= 2 && !GENERIC_MATCH_STOPWORDS.has(t))
  );
  if (candTokens.length === 0) return 0;

  let hits = 0;
  for (const token of candTokens) {
    if (queryTokens.has(token)) {
      hits += 1;
    }
  }
  if (hits === 0) return 0;
  const ratioScore = Math.round((hits / candTokens.length) * 85);
  return hits >= 2 ? Math.max(ratioScore, Math.min(88, 45 + hits * 15)) : ratioScore;
}

export function stripThinkingAndCleanRawReply(raw: string): string {
  return raw
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/<thinking>[\s\S]*?<\/thinking>/gi, "")
    .trim();
}

export function sanitizeForSpeech(text: string): string {
  let clean = stripThinkingAndCleanRawReply(text);
  clean = clean
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/[*_`~#>]+/g, " ")
    .replace(/\b[a-z0-9]{20,}\b/gi, "") // Drop raw CUID/token hashes
    .replace(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g, "$1 tháng $2 năm $3")
    .replace(/\b(\d{1,2})\/(\d{1,2})\b/g, "$1 tháng $2")
    .replace(/(\d{1,2}):(\d{2})\s*[-–—]\s*(\d{1,2}):(\d{2})/g, (_, h1, m1, h2, m2) => {
      const start = Number(m1) === 0 ? `${Number(h1)} giờ` : `${Number(h1)} giờ ${Number(m1)}`;
      const end = Number(m2) === 0 ? `${Number(h2)} giờ` : `${Number(h2)} giờ ${Number(m2)}`;
      return `${start} đến ${end}`;
    })
    .replace(/\b(\d{1,2}):(\d{2})\b/g, (_, h, m) =>
      Number(m) === 0 ? `${Number(h)} giờ` : `${Number(h)} giờ ${Number(m)}`
    )
    .replace(/\r?\n[-•*+]\s*/g, ". ")
    .replace(/\r?\n\d+\.\s*/g, ". ")
    .replace(/\r?\n+/g, ". ")
    .replace(/\.\s*\./g, ".")
    .replace(/\s+/g, " ")
    .trim();

  if (clean.length > 900) {
    const sliced = clean.slice(0, 880);
    const lastStop = Math.max(sliced.lastIndexOf("."), sliced.lastIndexOf(";"));
    clean = (lastStop > 400 ? sliced.slice(0, lastStop + 1) : `${sliced}...`).trim();
  }
  return clean;
}

export function getVietnamDateParts(date: Date): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  weekday: number;
  dateStr: string;
} {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: VI_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const pick = (type: string) => parts.find((p) => p.type === type)?.value || "";
  const year = Number(pick("year"));
  const month = Number(pick("month"));
  const day = Number(pick("day"));
  let hour = Number(pick("hour"));
  if (hour === 24) hour = 0;
  const minute = Number(pick("minute"));
  const weekday = WEEKDAY_MAP[pick("weekday")] ?? 1;
  const dateStr = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return { year, month, day, hour, minute, weekday, dateStr };
}

export function addDaysToDateStr(dateStr: string, days: number): string {
  const base = new Date(`${dateStr}T12:00:00+07:00`);
  base.setUTCDate(base.getUTCDate() + days);
  return getVietnamDateParts(base).dateStr;
}

export function formatViTimeHHMM(date: Date): string {
  const { hour, minute } = getVietnamDateParts(date);
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

export function formatViDateShort(date: Date): string {
  const { day, month } = getVietnamDateParts(date);
  return `${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}`;
}

function makeViDate(dateStr: string, hour: number, minute: number): Date {
  const hh = String(Math.max(0, Math.min(23, hour))).padStart(2, "0");
  const mm = String(Math.max(0, Math.min(59, minute))).padStart(2, "0");
  return new Date(`${dateStr}T${hh}:${mm}:00+07:00`);
}

function parseTimeToken(hourRaw: string, minRaw: string | undefined, periodHint?: string): { hour: number; minute: number } {
  let hour = Number(hourRaw);
  const minute = minRaw ? Number(minRaw) : 0;
  if (periodHint === "chieu" || periodHint === "toi") {
    if (hour >= 1 && hour <= 11) hour += 12;
  } else if (periodHint === "trua") {
    if (hour >= 1 && hour <= 5) hour += 12;
  }
  return { hour: Math.min(23, hour), minute: Math.min(59, minute) };
}

export function extractVietnamTimeWindow(message: string, now = new Date()): VietnamTimeWindow {
  const norm = normalizeViText(message);
  const todayParts = getVietnamDateParts(now);
  let dateStr = todayParts.dateStr;
  let dayLabel = "hôm nay";

  // 1. Explicit date parsing (dd/mm or dd/mm/yyyy or "ngay X thang Y")
  const slashDateMatch = norm.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/);
  const wordDateMatch = norm.match(/\bngay\s+(\d{1,2})\s+thang\s+(\d{1,2})(?:\s+nam\s+(\d{4}))?\b/);
  const matchedDate = slashDateMatch || wordDateMatch;

  if (matchedDate) {
    const d = Number(matchedDate[1]);
    const m = Number(matchedDate[2]);
    const y = matchedDate[3] ? Number(matchedDate[3]) : todayParts.year;
    if (d >= 1 && d <= 31 && m >= 1 && m <= 12) {
      dateStr = `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      dayLabel = `ngày ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}`;
    }
  } else if (/\b(ngay kia|ngay mot|mot)\b/.test(norm)) {
    dateStr = addDaysToDateStr(todayParts.dateStr, 2);
    dayLabel = `ngày ${formatViDateShort(makeViDate(dateStr, 12, 0))}`;
  } else if (/\b(ngay mai|sang mai|chieu mai|toi mai|trua mai|mai)\b/.test(norm)) {
    dateStr = addDaysToDateStr(todayParts.dateStr, 1);
    dayLabel = `ngày mai (${formatViDateShort(makeViDate(dateStr, 12, 0))})`;
  } else if (/\bhom nay\b/.test(norm)) {
    dateStr = todayParts.dateStr;
    dayLabel = `hôm nay (${formatViDateShort(makeViDate(dateStr, 12, 0))})`;
  } else {
    // Weekday detection: thu 2..thu 7, chu nhat
    let targetWeekday: number | null = null;
    if (/\b(chu nhat|cn)\b/.test(norm)) targetWeekday = 0;
    else if (/\bthu\s*(2|hai)\b/.test(norm)) targetWeekday = 1;
    else if (/\bthu\s*(3|ba)\b/.test(norm)) targetWeekday = 2;
    else if (/\bthu\s*(4|tu|bon)\b/.test(norm)) targetWeekday = 3;
    else if (/\bthu\s*(5|nam)\b/.test(norm)) targetWeekday = 4;
    else if (/\bthu\s*(6|sau)\b/.test(norm)) targetWeekday = 5;
    else if (/\bthu\s*(7|bay)\b/.test(norm)) targetWeekday = 6;

    if (targetWeekday !== null) {
      let delta = (targetWeekday - todayParts.weekday + 7) % 7;
      if (/\btuan sau\b/.test(norm) || /\btuan toi\b/.test(norm)) {
        if (delta <= 2) delta += 7;
      } else if (delta === 0) {
        delta = 0;
      }
      dateStr = addDaysToDateStr(todayParts.dateStr, delta);
      const vnDayNames = ["Chủ nhật", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"];
      dayLabel = `${vnDayNames[targetWeekday]} (${formatViDateShort(makeViDate(dateStr, 12, 0))})`;
    }
  }

  // 2. Period hint — check accented Vietnamese words carefully so "của tôi" / "tới" never collide with "tối",
  // and "chuyển sang" never collides with "sáng".
  const lowerAccented = message.toLowerCase();
  const hasAccentedWord = (pattern: string) =>
    new RegExp(`(?:^|[\\s,.;:!?()\\-])(${pattern})(?:$|[\\s,.;:!?()\\-])`, "i").test(lowerAccented);

  let periodHint: "sang" | "trua" | "chieu" | "toi" | undefined;
  if (
    hasAccentedWord("sáng|buổi sáng") ||
    /\b(buoi sang|sang nay|sang mai|sang kia|sang mot|sang thu|sang chu nhat|\d{1,2}\s*(?:h|gio)\s*sang)\b/.test(norm)
  ) {
    periodHint = "sang";
  } else if (
    hasAccentedWord("trưa|buổi trưa") ||
    /\b(buoi trua|trua nay|trua mai|trua thu|\d{1,2}\s*(?:h|gio)\s*trua)\b/.test(norm)
  ) {
    periodHint = "trua";
  } else if (
    hasAccentedWord("chiều|buổi chiều") ||
    /\b(buoi chieu|chieu nay|chieu mai|chieu kia|chieu mot|chieu thu|chieu chu nhat|\d{1,2}\s*(?:h|gio)\s*chieu)\b/.test(norm)
  ) {
    periodHint = "chieu";
  } else if (
    hasAccentedWord("tối|buổi tối") ||
    /\b(buoi toi|toi nay|toi mai|toi kia|toi thu|toi chu nhat|\d{1,2}\s*(?:h|gio)\s*toi)\b/.test(norm)
  ) {
    periodHint = "toi";
  }

  // 3. Explicit time range parsing: "tu 14h30 den 16h", "14:00 - 16:00", "2h den 4h chieu", "luc 9h"
  const rangeRegex =
    /(?:tu\s*)?(\d{1,2})\s*(?:h|gio|:)\s*(\d{1,2})?\s*(?:p|phut)?\s*(?:den|toi|-)\s*(\d{1,2})\s*(?:h|gio|:)\s*(\d{1,2})?\s*(?:p|phut)?/;
  const singleRegex = /(?:luc|vao|tu|khoang)\s*(\d{1,2})\s*(?:h|gio|:)\s*(\d{1,2})?/;

  let startsAt: Date;
  let endsAt: Date;
  let hasExplicitTime = false;
  let timeLabel = "";

  const rangeMatch = norm.match(rangeRegex);
  if (rangeMatch) {
    hasExplicitTime = true;
    const s = parseTimeToken(rangeMatch[1], rangeMatch[2], periodHint);
    let e = parseTimeToken(rangeMatch[3], rangeMatch[4], periodHint);
    // If user wrote "từ 14h đến 4h chiều" or "từ 1h đến 3h" with afternoon period ambiguity
    if (e.hour < s.hour && e.hour <= 11) {
      e = { hour: e.hour + 12, minute: e.minute };
    }
    startsAt = makeViDate(dateStr, s.hour, s.minute);
    endsAt = makeViDate(dateStr, e.hour, e.minute);
    if (endsAt <= startsAt) {
      endsAt = new Date(startsAt.getTime() + 2 * 3_600_000);
    }
    timeLabel = `${formatViTimeHHMM(startsAt)}–${formatViTimeHHMM(endsAt)}`;
  } else {
    const singleMatch = norm.match(singleRegex);
    if (singleMatch) {
      hasExplicitTime = true;
      const s = parseTimeToken(singleMatch[1], singleMatch[2], periodHint);
      startsAt = makeViDate(dateStr, s.hour, s.minute);
      endsAt = new Date(startsAt.getTime() + 2 * 3_600_000);
      timeLabel = `từ ${formatViTimeHHMM(startsAt)}–${formatViTimeHHMM(endsAt)}`;
    } else if (periodHint === "sang") {
      hasExplicitTime = true;
      startsAt = makeViDate(dateStr, 8, 0);
      endsAt = makeViDate(dateStr, 11, 30);
      timeLabel = "buổi sáng (08:00–11:30)";
    } else if (periodHint === "trua") {
      hasExplicitTime = true;
      startsAt = makeViDate(dateStr, 11, 30);
      endsAt = makeViDate(dateStr, 13, 30);
      timeLabel = "buổi trưa (11:30–13:30)";
    } else if (periodHint === "chieu") {
      hasExplicitTime = true;
      startsAt = makeViDate(dateStr, 13, 30);
      endsAt = makeViDate(dateStr, 17, 30);
      timeLabel = "buổi chiều (13:30–17:30)";
    } else if (periodHint === "toi") {
      hasExplicitTime = true;
      startsAt = makeViDate(dateStr, 18, 0);
      endsAt = makeViDate(dateStr, 21, 0);
      timeLabel = "buổi tối (18:00–21:00)";
    } else {
      startsAt = makeViDate(dateStr, 7, 30);
      endsAt = makeViDate(dateStr, 17, 30);
      timeLabel = "cả ngày (07:30–17:30)";
    }
  }

  // 4. Room capacity parsing
  let minCapacity: number | undefined;
  const capMatch = norm.match(/\b(\d{1,3})\s*(?:nguoi|cho|ghe|thanh vien)\b/);
  if (capMatch) {
    const parsedCap = Number(capMatch[1]);
    if (parsedCap > 0 && parsedCap <= 500) {
      minCapacity = parsedCap;
    }
  }

  return {
    dateStr,
    labelVi: `${timeLabel} ${dayLabel}`.trim(),
    startsAt,
    endsAt,
    hasExplicitTime,
    minCapacity,
  };
}
