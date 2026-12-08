export interface MobileMentionCandidate {
  id: string;
  name: string;
  isGroup?: boolean;
  subtitle?: string;
}

export type RichTextSegment =
  | { type: "text"; value: string }
  | { type: "mention"; label: string; id?: string };

export function normalizeViSearch(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

/**
 * Detects an active trailing `@query` token at the end of a mobile input string
 * so the mobile UI can display an autocomplete member/org strip.
 */
export function extractActiveMentionQuery(
  text: string
): { query: string; triggerIndex: number } | null {
  if (!text) return null;
  const atIndex = text.lastIndexOf("@");
  if (atIndex < 0) return null;

  // `@` must be at the beginning of input or immediately preceded by whitespace
  if (atIndex > 0 && !/\s/.test(text[atIndex - 1])) {
    return null;
  }

  const query = text.slice(atIndex + 1);
  if (query.includes("\n") || query.length > 30) {
    return null;
  }

  return { query, triggerIndex: atIndex };
}

export function applyMentionSelection(
  text: string,
  triggerIndex: number,
  candidate: MobileMentionCandidate
): string {
  const prefix = text.slice(0, triggerIndex);
  return `${prefix}@${candidate.name} `;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeAttr(text: string): string {
  return escapeHtml(text);
}

/**
 * Serializes plain mobile input containing `@Name` tokens from `selectedMentions`
 * into Tiptap/NotificationEngine-compatible HTML containing `data-id="..."` spans.
 */
export function serializeMobileMentionsToHtml(
  plainText: string,
  selectedMentions: MobileMentionCandidate[]
): string {
  const trimmed = plainText.trim();
  if (!trimmed) return "";

  const uniqueMap = new Map<string, MobileMentionCandidate>();
  for (const m of selectedMentions) {
    if (m.id && m.name && !uniqueMap.has(m.id)) {
      uniqueMap.set(m.id, m);
    }
  }
  const sorted = Array.from(uniqueMap.values()).sort(
    (a, b) => b.name.length - a.name.length
  );

  let out = "";
  let cursor = 0;
  let hasMention = false;

  while (cursor < trimmed.length) {
    let matched: MobileMentionCandidate | null = null;
    if (trimmed[cursor] === "@") {
      for (const cand of sorted) {
        const token = `@${cand.name}`;
        if (trimmed.startsWith(token, cursor)) {
          const afterIndex = cursor + token.length;
          const nextChar = trimmed[afterIndex];
          if (
            afterIndex === trimmed.length ||
            /[\s,.;:!?)]/.test(nextChar)
          ) {
            matched = cand;
            break;
          }
        }
      }
    }

    if (matched) {
      hasMention = true;
      const label = `@${matched.name}`;
      out += `<span class="mention" data-type="mention" data-id="${escapeAttr(matched.id)}" data-label="${escapeAttr(matched.name)}">${escapeHtml(label)}</span>`;
      cursor += label.length;
    } else {
      const ch = trimmed[cursor];
      out += ch === "\n" ? "<br/>" : escapeHtml(ch);
      cursor += 1;
    }
  }

  return hasMention ? `<p>${out}</p>` : trimmed;
}

function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function stripTagsAndDecode(raw: string): string {
  const normalizedBreaks = raw
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>\s*<p[^>]*>/gi, "\n");
  return decodeHtmlEntities(normalizedBreaks.replace(/<[^>]+>/g, ""));
}

/**
 * Safely parses Web Tiptap HTML (or plain text) into text and `@mention` segments
 * without using `dangerouslySetInnerHTML`.
 */
export function parseHtmlWithMentions(
  raw?: string | null
): RichTextSegment[] {
  if (!raw) return [];

  const mentionTagRegex =
    /<span([^>]*(?:data-id="[^"]+"|class="[^"]*mention[^"]*")[^>]*)>([\s\S]*?)<\/span>/gi;

  const segments: RichTextSegment[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = mentionTagRegex.exec(raw)) !== null) {
    if (match.index > lastIndex) {
      const before = stripTagsAndDecode(raw.slice(lastIndex, match.index));
      if (before) segments.push(...splitPlainTextMentions(before));
    }
    const attrs = match[1] || "";
    const id = attrs.match(/data-id="([^"]+)"/i)?.[1] || undefined;
    const rawLabel = stripTagsAndDecode(match[2]).trim();
    const label = rawLabel.startsWith("@") ? rawLabel : `@${rawLabel}`;
    if (label !== "@") {
      segments.push({ type: "mention", label, id });
    }
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < raw.length) {
    const tail = stripTagsAndDecode(raw.slice(lastIndex));
    if (tail) segments.push(...splitPlainTextMentions(tail));
  }

  // Collapse leading/trailing whitespace if completely empty
  return segments.filter((seg) =>
    seg.type === "text" ? seg.value.length > 0 : seg.label.length > 1
  );
}

function splitPlainTextMentions(text: string): RichTextSegment[] {
  const result: RichTextSegment[] = [];
  const plainAtRegex = /(^|\s)(@[\p{L}\p{N}_.-]+)/gu;
  let cursor = 0;
  let m: RegExpExecArray | null;

  while ((m = plainAtRegex.exec(text)) !== null) {
    const prefix = m[1];
    const token = m[2];
    const tokenStart = m.index + prefix.length;
    if (tokenStart > cursor) {
      result.push({ type: "text", value: text.slice(cursor, tokenStart) });
    }
    result.push({ type: "mention", label: token });
    cursor = tokenStart + token.length;
  }

  if (cursor < text.length) {
    result.push({ type: "text", value: text.slice(cursor) });
  }

  return result;
}
