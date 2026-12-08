import SwiftUI

enum AppTheme {
    static let background = Color(red: 0.043, green: 0.055, blue: 0.102)       // #0B0E1A
    static let surface = Color(red: 0.086, green: 0.106, blue: 0.176)          // #161B2D
    static let surfaceElevated = Color(red: 0.125, green: 0.153, blue: 0.247)  // #20273F
    static let border = Color.white.opacity(0.09)
    static let primary = Color(red: 0.976, green: 0.451, blue: 0.086)          // #F97316
    static let info = Color(red: 0.220, green: 0.741, blue: 0.973)             // #38BDF8
    static let success = Color(red: 0.204, green: 0.827, blue: 0.600)          // #34D399
    static let warning = Color(red: 0.984, green: 0.749, blue: 0.141)          // #FBBF24
    static let danger = Color(red: 0.973, green: 0.443, blue: 0.443)           // #F87171
    static let textPrimary = Color.white
    static let textSecondary = Color(red: 0.580, green: 0.639, blue: 0.722)    // #94A3B8
}

struct StatusPill: View {
    let text: String
    let color: Color

    var body: some View {
        Text(text)
            .font(.caption2.weight(.bold))
            .foregroundColor(color)
            .padding(.horizontal, 8)
            .padding(.vertical, 4)
            .background(color.opacity(0.16))
            .overlay(
                Capsule()
                    .stroke(color.opacity(0.35), lineWidth: 1)
            )
            .clipShape(Capsule())
    }
}

struct EmptyStateView: View {
    let systemImage: String
    let title: String
    let subtitle: String

    var body: some View {
        VStack(spacing: 12) {
            Image(systemName: systemImage)
                .font(.system(size: 38))
                .foregroundColor(AppTheme.info.opacity(0.85))
            Text(title)
                .font(.headline)
                .foregroundColor(AppTheme.textPrimary)
                .multilineTextAlignment(.center)
            Text(subtitle)
                .font(.subheadline)
                .foregroundColor(AppTheme.textSecondary)
                .multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 44)
        .padding(.horizontal, 24)
    }
}

enum DateFormatting {
    private static let isoWithFractional: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f
    }()

    private static let isoStandard: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime]
        return f
    }()

    private static let dayTimeFormatter: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "vi_VN")
        f.dateFormat = "HH:mm • dd/MM/yyyy"
        return f
    }()

    private static let shortDateFormatter: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "vi_VN")
        f.dateFormat = "dd/MM/yyyy"
        return f
    }()

    private static let timeOnlyFormatter: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "vi_VN")
        f.dateFormat = "HH:mm"
        return f
    }()

    static func parse(_ raw: String?) -> Date? {
        guard let raw = raw, !raw.isEmpty else { return nil }
        if let d = isoWithFractional.date(from: raw) { return d }
        if let d = isoStandard.date(from: raw) { return d }
        return nil
    }

    static func isoString(from date: Date) -> String {
        isoStandard.string(from: date)
    }

    static func formatDateTime(_ raw: String?) -> String {
        guard let date = parse(raw) else { return "Chưa đặt hạn" }
        return dayTimeFormatter.string(from: date)
    }

    static func formatDate(_ raw: String?) -> String {
        guard let date = parse(raw) else { return "Không hạn" }
        return shortDateFormatter.string(from: date)
    }

    static func formatTimeRange(start: String?, end: String?) -> String {
        guard let s = parse(start), let e = parse(end) else { return "" }
        return "\(timeOnlyFormatter.string(from: s)) – \(timeOnlyFormatter.string(from: e))"
    }
}

extension String {
    var strippingHTML: String {
        let withBreaks = self
            .replacingOccurrences(of: "<br\\s*/?>", with: "\n", options: .regularExpression)
            .replacingOccurrences(of: "</p>\\s*<p[^>]*>", with: "\n", options: .regularExpression)
        let noTags = withBreaks.replacingOccurrences(of: "<[^>]+>", with: " ", options: .regularExpression)
        return noTags
            .replacingOccurrences(of: "&nbsp;", with: " ")
            .replacingOccurrences(of: "&amp;", with: "&")
            .replacingOccurrences(of: "&lt;", with: "<")
            .replacingOccurrences(of: "&gt;", with: ">")
            .replacingOccurrences(of: "&quot;", with: "\"")
            .replacingOccurrences(of: "&#39;", with: "'")
            .replacingOccurrences(of: "[ \\t]+", with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    func attributedWithMentions() -> AttributedString {
        let clean = self.strippingHTML
        var attr = AttributedString(clean)
        guard let regex = try? NSRegularExpression(pattern: "(^|\\s)(@[\\p{L}\\p{N}_.\\-]+)", options: []) else {
            return attr
        }
        let nsRange = NSRange(clean.startIndex..<clean.endIndex, in: clean)
        for match in regex.matches(in: clean, options: [], range: nsRange) {
            let tokenRangeNS = match.range(at: 2)
            guard let swiftRange = Range(tokenRangeNS, in: clean),
                  let lower = AttributedString.Index(swiftRange.lowerBound, within: attr),
                  let upper = AttributedString.Index(swiftRange.upperBound, within: attr) else { continue }
            attr[lower..<upper].foregroundColor = AppTheme.info
            attr[lower..<upper].font = .subheadline.weight(.bold)
        }
        return attr
    }
}

struct MentionCandidate: Identifiable, Hashable {
    let id: String
    let name: String
    let isGroup: Bool
}

enum MentionHelper {
    static func normalizeSearch(_ raw: String) -> String {
        raw.replacingOccurrences(of: "đ", with: "d")
            .replacingOccurrences(of: "Đ", with: "D")
            .folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "vi_VN"))
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    static func activeQuery(in text: String) -> (query: String, triggerIndex: String.Index)? {
        guard let atIdx = text.lastIndex(of: "@") else { return nil }
        if atIdx > text.startIndex {
            let before = text[text.index(before: atIdx)]
            if !before.isWhitespace { return nil }
        }
        let query = String(text[text.index(after: atIdx)...])
        if query.contains("\n") || query.count > 30 { return nil }
        return (query, atIdx)
    }

    static func apply(_ candidate: MentionCandidate, to text: String, triggerIndex: String.Index) -> String {
        let prefix = String(text[..<triggerIndex])
        return "\(prefix)@\(candidate.name) "
    }

    private static func escapeHtml(_ s: String) -> String {
        s.replacingOccurrences(of: "&", with: "&amp;")
            .replacingOccurrences(of: "<", with: "&lt;")
            .replacingOccurrences(of: ">", with: "&gt;")
            .replacingOccurrences(of: "\"", with: "&quot;")
            .replacingOccurrences(of: "'", with: "&#39;")
    }

    static func serializeToHTML(_ text: String, mentions: [MentionCandidate]) -> String {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return "" }

        var unique: [String: MentionCandidate] = [:]
        for m in mentions where !m.id.isEmpty && !m.name.isEmpty {
            unique[m.id] = m
        }
        let sorted = unique.values.sorted { $0.name.count > $1.name.count }

        var result = ""
        var idx = trimmed.startIndex
        var hasMention = false

        while idx < trimmed.endIndex {
            var matched: MentionCandidate? = nil
            if trimmed[idx] == "@" {
                let remaining = trimmed[idx...]
                for cand in sorted {
                    let token = "@\(cand.name)"
                    if remaining.hasPrefix(token) {
                        let afterIdx = trimmed.index(idx, offsetBy: token.count)
                        if afterIdx == trimmed.endIndex || trimmed[afterIdx].isWhitespace || ",.;:!?".contains(trimmed[afterIdx]) {
                            matched = cand
                            break
                        }
                    }
                }
            }

            if let m = matched {
                hasMention = true
                let label = "@\(m.name)"
                result += "<span class=\"mention\" data-type=\"mention\" data-id=\"\(escapeHtml(m.id))\" data-label=\"\(escapeHtml(m.name))\">\(escapeHtml(label))</span>"
                idx = trimmed.index(idx, offsetBy: label.count)
            } else {
                let ch = trimmed[idx]
                result += ch == "\n" ? "<br/>" : escapeHtml(String(ch))
                idx = trimmed.index(after: idx)
            }
        }

        return hasMention ? "<p>\(result)</p>" : trimmed
    }
}
