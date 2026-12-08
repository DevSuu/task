import { describe, expect, it } from "vitest";
import {
  applyMentionSelection,
  extractActiveMentionQuery,
  normalizeViSearch,
  parseHtmlWithMentions,
  serializeMobileMentionsToHtml,
} from "./mention-utils";

describe("mobile-preview mention-utils", () => {
  it("normalizes Vietnamese search queries diacritic-insensitively", () => {
    expect(normalizeViSearch("Nguyễn Minh Ánh")).toBe("nguyen minh anh");
    expect(normalizeViSearch("Đoàn Kỹ Thuật")).toBe("doan ky thuat");
  });

  it("extracts active trailing @query and applies candidate selection cleanly", () => {
    expect(extractActiveMentionQuery("Nhờ @minh")).toEqual({
      query: "minh",
      triggerIndex: 4,
    });
    expect(extractActiveMentionQuery("email@utt.edu.vn")).toBeNull();

    const updated = applyMentionSelection("Nhờ @minh", 4, {
      id: "u-1",
      name: "Nguyễn Minh Anh",
    });
    expect(updated).toBe("Nhờ @Nguyễn Minh Anh ");
  });

  it("serializes selected mentions into NotificationEngine/Tiptap data-id HTML and escapes XSS", () => {
    const html = serializeMobileMentionsToHtml(
      "Nhờ @Nguyễn Minh Anh và @Bộ môn Đường bộ xử lý <script>alert(1)</script>",
      [
        { id: "u-1", name: "Nguyễn Minh Anh" },
        { id: "org-2", name: "Bộ môn Đường bộ", isGroup: true },
      ]
    );

    expect(html).toContain('data-id="u-1"');
    expect(html).toContain('data-id="org-2"');
    expect(html).toContain("@Nguyễn Minh Anh");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).not.toContain("<script>");

    const ids: string[] = [];
    const regex = /data-id="([^"]+)"/g;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(html)) !== null) {
      ids.push(m[1]);
    }
    expect(ids).toEqual(["u-1", "org-2"]);
  });

  it("parses Tiptap HTML into clean text and mention badges without leaking tags", () => {
    const html =
      '<p>Nhờ <span class="mentionBadge" data-type="mention" data-id="u-1" data-label="Minh Anh">@Minh Anh</span> kiểm tra tiến độ nhé!</p>';
    const segments = parseHtmlWithMentions(html);

    expect(segments).toEqual([
      { type: "text", value: "Nhờ " },
      { type: "mention", id: "u-1", label: "@Minh Anh" },
      { type: "text", value: " kiểm tra tiến độ nhé!" },
    ]);
  });
});
