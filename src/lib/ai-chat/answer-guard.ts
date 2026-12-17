import { normalizeViText, sanitizeForSpeech, stripThinkingAndCleanRawReply } from "./vietnam-date-parser";

/**
 * Escape raw control characters (newline, tab...) that small models often put inside JSON string
 * literals, which makes `JSON.parse` fail. Characters outside string literals are left untouched.
 */
export function repairJsonStringLiterals(input: string): string {
  let out = "";
  let inString = false;
  let escaped = false;
  for (const ch of input) {
    if (inString) {
      if (escaped) {
        out += ch;
        escaped = false;
        continue;
      }
      if (ch === "\\") {
        out += ch;
        escaped = true;
        continue;
      }
      if (ch === '"') {
        inString = false;
        out += ch;
        continue;
      }
      if (ch === "\n") {
        out += "\\n";
        continue;
      }
      if (ch === "\r") {
        continue;
      }
      if (ch === "\t") {
        out += "\\t";
        continue;
      }
      out += ch;
    } else {
      if (ch === '"') inString = true;
      out += ch;
    }
  }
  return out;
}

function extractField(raw: string, field: string): string | null {
  const re = new RegExp(`"${field}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`, "s");
  const match = raw.match(re);
  if (!match) return null;
  try {
    return JSON.parse(`"${repairJsonStringLiterals(`"${match[1]}"`).slice(1, -1)}"`);
  } catch {
    return match[1].replace(/\\n/g, "\n").replace(/\\"/g, '"');
  }
}

/** Parse `{displayText, spokenText}` from an LLM answer, tolerating code fences, raw newlines and plain text. */
export function parseLlmAnswer(rawContent: string): { displayText: string; spokenText: string } {
  const cleaned = stripThinkingAndCleanRawReply(rawContent);
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : cleaned;

  const first = candidate.indexOf("{");
  const last = candidate.lastIndexOf("}");
  if (first >= 0 && last > first) {
    const objectText = candidate.slice(first, last + 1);
    for (const attempt of [objectText, repairJsonStringLiterals(objectText)]) {
      try {
        const parsed = JSON.parse(attempt) as { displayText?: unknown; spokenText?: unknown };
        if (typeof parsed.displayText === "string" && parsed.displayText.trim()) {
          const displayText = parsed.displayText.trim();
          const spoken =
            typeof parsed.spokenText === "string" && parsed.spokenText.trim() ? parsed.spokenText : displayText;
          return { displayText, spokenText: sanitizeForSpeech(spoken) };
        }
      } catch {
        // try next strategy
      }
    }

    const display = extractField(objectText, "displayText");
    if (display && display.trim()) {
      const spoken = extractField(objectText, "spokenText");
      return {
        displayText: display.trim(),
        spokenText: sanitizeForSpeech(spoken && spoken.trim() ? spoken : display),
      };
    }
  }

  // Never show raw JSON syntax to the user
  const plain = candidate.replace(/^\s*\{?\s*"?displayText"?\s*:\s*"?/i, "").trim();
  return { displayText: plain, spokenText: sanitizeForSpeech(plain) };
}

// ---------------------------------------------------------------------------
// Read-only guard
// ---------------------------------------------------------------------------
const ACTION_VERBS = "dat|book|tao|them|sua|xoa|huy|doi|chuyen|duyet|phe duyet|giao|danh dau|cap nhat|gia han|dang ky";

const MUTATION_PATTERNS: RegExp[] = [
  new RegExp(`\\b(giup|ho)\\s+(toi|minh|em|anh|chi)\\s+(${ACTION_VERBS})\\b`),
  new RegExp(`^(hay\\s+|vui long\\s+|lam on\\s+|nho\\s+|ban\\s+)?(${ACTION_VERBS})\\s`),
  new RegExp(`\\b(${ACTION_VERBS})\\b.*\\b(giup|ho|luon|ngay di|duoc khong)\\b`),
];

/** True when the user asks the assistant to change data (book, create, edit, delete, approve...). */
export function detectMutationIntent(message: string): boolean {
  const norm = normalizeViText(message);
  if (!norm) return false;
  return MUTATION_PATTERNS.some((re) => re.test(norm));
}

export const READ_ONLY_NOTICE =
  "Mình đang ở chế độ hỏi đáp chỉ đọc nên không thể đặt, tạo hay sửa dữ liệu giúp bạn. Bạn hãy mở tab Lịch & Phòng, Công việc hoặc Thiết bị trong ứng dụng để thao tác.";

const OFFER_SENTENCE_PATTERNS: RegExp[] = [
  /bạn có muốn (tôi |mình |em )?(đặt|tạo|thêm|sửa|xoá|xóa|huỷ|hủy|giao|duyệt|đăng ký|cập nhật|đánh dấu|gia hạn)/i,
  /(tôi|mình|em) (sẽ|đã|có thể|xin phép) (đặt|tạo|thêm|sửa|xoá|xóa|huỷ|hủy|giao|duyệt|đăng ký|cập nhật|đánh dấu|gia hạn)/i,
  /(đã|vừa) (đặt|tạo|thêm|sửa|xoá|xóa|huỷ|hủy|giao|duyệt|cập nhật) (xong|thành công|giúp bạn|cho bạn)/i,
];

function splitSentences(text: string): string[] {
  return text.split(/(?<=[.!?])\s+|\n+/).filter((s) => s.trim().length > 0);
}

const DECLINE_SENTENCE_PATTERN =
  /(chỉ hỗ trợ tra cứu|chế độ (hỏi đáp )?chỉ đọc|không thể (đặt|tạo|sửa|xoá|xóa|thực hiện|giúp)|không có (quyền|khả năng) (đặt|tạo|sửa|thực hiện))/i;

function removeDeclineSentences(text: string): string {
  return text
    .split("\n")
    .map((line) =>
      splitSentences(line)
        .filter((s) => !DECLINE_SENTENCE_PATTERN.test(s))
        .join(" ")
    )
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function removeOfferSentences(text: string): { text: string; removed: boolean } {
  const lines = text.split("\n");
  let removed = false;
  const kept = lines.map((line) => {
    const sentences = splitSentences(line);
    if (sentences.length === 0) return line;
    const filtered = sentences.filter((s) => {
      const hit = OFFER_SENTENCE_PATTERNS.some((re) => re.test(s));
      if (hit) removed = true;
      return !hit;
    });
    return filtered.join(" ");
  });
  return { text: kept.join("\n").replace(/\n{3,}/g, "\n\n").trim(), removed };
}

/**
 * Enforce read-only behaviour on any answer (LLM or local): strip sentences that offer to or claim to
 * change data, and make sure mutation requests get an explicit read-only notice.
 */
export function enforceReadOnlyAnswer(
  answer: { displayText: string; spokenText: string },
  mutationIntent: boolean
): { displayText: string; spokenText: string } {
  const display = removeOfferSentences(answer.displayText);
  const spoken = removeOfferSentences(answer.spokenText);
  const needsNotice = mutationIntent || display.removed || spoken.removed;

  if (needsNotice) {
    // Replace the model's own (often incomplete) refusal with one consistent notice that also names the tabs.
    const displayRest = removeDeclineSentences(display.text);
    const spokenRest = removeDeclineSentences(spoken.text);
    return {
      displayText: displayRest ? `${READ_ONLY_NOTICE}\n\n${displayRest}` : READ_ONLY_NOTICE,
      spokenText: sanitizeForSpeech(spokenRest ? `${READ_ONLY_NOTICE} ${spokenRest}` : READ_ONLY_NOTICE),
    };
  }
  return {
    displayText: display.text || READ_ONLY_NOTICE,
    spokenText: spoken.text || sanitizeForSpeech(READ_ONLY_NOTICE),
  };
}
