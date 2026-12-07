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
        let noTags = replacingOccurrences(of: "<[^>]+>", with: " ", options: .regularExpression)
        return noTags
            .replacingOccurrences(of: "&nbsp;", with: " ")
            .replacingOccurrences(of: "&amp;", with: "&")
            .replacingOccurrences(of: "&lt;", with: "<")
            .replacingOccurrences(of: "&gt;", with: ">")
            .replacingOccurrences(of: "\\s+", with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }
}
