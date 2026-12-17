import SwiftUI
import UIKit

private struct AiTypingIndicatorBubble: View {
    var body: some View {
        HStack {
            TimelineView(.animation) { timeline in
                let t = timeline.date.timeIntervalSinceReferenceDate
                HStack(spacing: 6) {
                    ForEach(0..<3, id: \.self) { index in
                        let phase = (t * 5.4) - (Double(index) * 0.65)
                        let bounce = max(0.0, sin(phase))
                        Circle()
                            .fill(AppTheme.info.opacity(0.42 + 0.58 * bounce))
                            .frame(width: 8, height: 8)
                            .offset(y: -5.5 * bounce)
                    }
                }
                .padding(.horizontal, 15)
                .padding(.vertical, 13)
                .background(AppTheme.surface)
                .overlay(
                    RoundedRectangle(cornerRadius: 16)
                        .stroke(AppTheme.border, lineWidth: 1)
                )
                .clipShape(RoundedRectangle(cornerRadius: 16))
            }
            Spacer(minLength: 40)
        }
    }
}

private struct AiBubbleOrbGraphic: View, Equatable {
    let size: CGFloat
    let isLive: Bool
    let isDragging: Bool

    @State private var pulse = false

    static func == (lhs: AiBubbleOrbGraphic, rhs: AiBubbleOrbGraphic) -> Bool {
        lhs.size == rhs.size && lhs.isLive == rhs.isLive && lhs.isDragging == rhs.isDragging
    }

    var body: some View {
        ZStack {
            if isLive {
                Circle()
                    .stroke(AppTheme.info.opacity(pulse ? 0.16 : 0.68), lineWidth: 3)
                    .frame(width: size + 14, height: size + 14)
                    .scaleEffect(pulse ? 1.18 : 0.96)
                    .onAppear { pulse = true }
                    .onDisappear { pulse = false }
                    .animation(.easeInOut(duration: 1.1).repeatForever(autoreverses: true), value: pulse)
            }

            ZStack {
                Circle()
                    .fill(
                        LinearGradient(
                            colors: [
                                Color(red: 0.055, green: 0.647, blue: 0.914),
                                Color(red: 0.145, green: 0.388, blue: 0.922)
                            ],
                            startPoint: .topLeading,
                            endPoint: .bottomTrailing
                        )
                    )
                    .frame(width: size, height: size)
                    .overlay(
                        Circle()
                            .stroke(Color.white.opacity(isDragging ? 0.48 : 0.28), lineWidth: 1.5)
                    )

                VStack(spacing: 1) {
                    Image(systemName: isLive ? "waveform.circle.fill" : "sparkles")
                        .font(.system(size: 19, weight: .bold))
                        .foregroundColor(.white)
                    Text("AI")
                        .font(.system(size: 9, weight: .black))
                        .foregroundColor(.white.opacity(0.95))
                }
            }
            .compositingGroup()
            .scaleEffect(isDragging ? 1.08 : 1.0)
            .shadow(
                color: AppTheme.info.opacity(isDragging ? 0.55 : 0.38),
                radius: isDragging ? 14 : 9,
                x: 0,
                y: isDragging ? 8 : 5
            )
        }
        .frame(width: size, height: size)
        .contentShape(Circle())
    }
}

struct AiChatDisplayMessage: Identifiable {
    let id: String
    let role: String // "user" | "assistant"
    let text: String
    let spokenText: String?
    let cards: [AiChatCard]
    let suggestions: [String]
    let modelName: String?
}

struct FloatingAiBubbleOverlay: View {
    @EnvironmentObject var auth: AuthManager
    @Environment(\.scenePhase) private var scenePhase

    @StateObject private var speechEngine = SpeechConversationEngine()
    @State private var isSheetPresented = false
    @AppStorage("utt_ai_bubble_dock_right") private var dockOnRight: Bool = true
    @AppStorage("utt_ai_bubble_v_fraction") private var verticalFraction: Double = 0.66
    @State private var dragTranslation: CGSize = .zero
    @State private var isDragging: Bool = false

    @State private var llmConfigured = false
    @State private var configuredModel = "muse"
    @State private var messages: [AiChatDisplayMessage] = []
    @State private var isSending = false
    @State private var errorMessage: String? = nil

    private static let canvasSpaceName = "AiBubbleCanvasSpace"

    var body: some View {
        GeometryReader { geo in
            let safeWidth = max(280, geo.size.width)
            let safeHeight = max(320, geo.size.height)
            let bubbleSize: CGFloat = 54
            let edgeMargin: CGFloat = 14
            let minY: CGFloat = 68
            let maxY: CGFloat = max(minY, safeHeight - bubbleSize - 136)
            let baseX: CGFloat = dockOnRight ? (safeWidth - bubbleSize - edgeMargin) : edgeMargin
            let baseY: CGFloat = min(max(minY, CGFloat(verticalFraction) * safeHeight), maxY)

            ZStack(alignment: .topLeading) {
                Color.clear
                    .allowsHitTesting(false)

                AiBubbleOrbGraphic(
                    size: bubbleSize,
                    isLive: speechEngine.isLiveModeActive,
                    isDragging: isDragging
                )
                .equatable()
                .offset(
                    x: baseX + dragTranslation.width,
                    y: baseY + dragTranslation.height
                )
                .highPriorityGesture(
                    DragGesture(minimumDistance: 0, coordinateSpace: .named(Self.canvasSpaceName))
                        .onChanged { value in
                            let dx = value.translation.width
                            let dy = value.translation.height
                            let movedDistance = hypot(dx, dy)

                            var tx = Transaction()
                            tx.disablesAnimations = true
                            withTransaction(tx) {
                                if !isDragging && movedDistance > 5 {
                                    isDragging = true
                                    UIImpactFeedbackGenerator(style: .light).impactOccurred()
                                }
                                if isDragging || movedDistance > 5 {
                                    dragTranslation = value.translation
                                }
                            }
                        }
                        .onEnded { value in
                            let dx = value.translation.width
                            let dy = value.translation.height
                            let movedDistance = hypot(dx, dy)

                            if !isDragging && movedDistance <= 8 {
                                dragTranslation = .zero
                                UIImpactFeedbackGenerator(style: .light).impactOccurred()
                                isSheetPresented = true
                                return
                            }

                            // Project natural flick momentum like iOS AssistiveTouch / Chat Heads
                            let projectedCenterX = baseX + bubbleSize / 2 + dx + (value.predictedEndTranslation.width - dx) * 0.42
                            let projectedY = baseY + dy + (value.predictedEndTranslation.height - dy) * 0.28
                            let targetY = min(max(minY, projectedY), maxY)

                            withAnimation(.interpolatingSpring(stiffness: 330, damping: 27)) {
                                dockOnRight = projectedCenterX >= safeWidth / 2
                                verticalFraction = Double(targetY / safeHeight)
                                dragTranslation = .zero
                                isDragging = false
                            }
                        }
                )
            }
            .frame(width: geo.size.width, height: geo.size.height, alignment: .topLeading)
            .coordinateSpace(name: Self.canvasSpaceName)
        }
        .onAppear {
            speechEngine.onFinalTranscript = { spokenQuestion in
                await sendQuestion(spokenQuestion, mode: "speech")
            }
            Task {
                await loadVocabulary()
            }
        }
        .onChange(of: scenePhase) { newPhase in
            if newPhase == .background {
                speechEngine.stopAll()
            }
        }
        .sheet(isPresented: $isSheetPresented) {
            AiChatbotSheetView(
                speechEngine: speechEngine,
                llmConfigured: llmConfigured,
                configuredModel: configuredModel,
                messages: $messages,
                isSending: $isSending,
                errorMessage: $errorMessage,
                onSendQuestion: { question, mode in
                    await sendQuestion(question, mode: mode)
                },
                onReloadVocabulary: {
                    await loadVocabulary()
                }
            )
            .environmentObject(auth)
            .preferredColorScheme(.dark)
        }
    }

    @MainActor
    private func loadVocabulary() async {
        guard let token = auth.token, !token.isEmpty else { return }
        do {
            let res: AiVocabularyResponse = try await APIClient.shared.request(
                "/api/ai-chat/vocabulary",
                method: "GET",
                baseURL: auth.serverURL,
                token: token
            )
            speechEngine.contextualStrings = res.contextualStrings
            llmConfigured = res.llmConfigured
            configuredModel = res.model
        } catch {
            // Keep local defaults if offline
        }
    }

    @MainActor
    private func sendQuestion(_ rawQuestion: String, mode: String) async {
        let clean = rawQuestion.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !clean.isEmpty, let token = auth.token, !token.isEmpty else { return }

        let userMsg = AiChatDisplayMessage(
            id: "u-\(UUID().uuidString)",
            role: "user",
            text: clean,
            spokenText: nil,
            cards: [],
            suggestions: [],
            modelName: nil
        )
        let historyTurns = messages.suffix(6).map { AiChatHistoryTurn(role: $0.role, content: $0.text) }
        messages.append(userMsg)
        errorMessage = nil
        isSending = true

        do {
            let res: AiChatResponse = try await APIClient.shared.request(
                "/api/ai-chat/chat",
                method: "POST",
                body: AiChatRequest(message: clean, mode: mode, history: historyTurns),
                baseURL: auth.serverURL,
                token: token,
                timeout: 60
            )

            let botMsg = AiChatDisplayMessage(
                id: res.replyId,
                role: "assistant",
                text: res.displayText,
                spokenText: res.spokenText,
                cards: res.cards,
                suggestions: res.suggestions,
                modelName: res.modelName
            )
            messages.append(botMsg)
            isSending = false

            if mode == "speech" {
                let textToSpeak = res.spokenText.isEmpty ? res.displayText : res.spokenText
                speechEngine.speak(
                    text: textToSpeak,
                    replyId: botMsg.id,
                    continueLiveAfter: speechEngine.isLiveModeActive
                )
            }
        } catch {
            isSending = false
            let errText = error.localizedDescription
            errorMessage = errText
            if mode == "speech" && speechEngine.isLiveModeActive {
                speechEngine.speak(
                    text: "Xin lỗi, hiện không kết nối được máy chủ. \(errText)",
                    replyId: "err-\(UUID().uuidString)",
                    continueLiveAfter: true
                )
            }
        }
    }
}

struct AiChatbotSheetView: View {
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject var auth: AuthManager
    @ObservedObject var speechEngine: SpeechConversationEngine

    let llmConfigured: Bool
    let configuredModel: String
    @Binding var messages: [AiChatDisplayMessage]
    @Binding var isSending: Bool
    @Binding var errorMessage: String?

    let onSendQuestion: (String, String) async -> Void
    let onReloadVocabulary: () async -> Void

    @State private var selectedMode: String = "text" // "text" | "speech"
    @State private var draftText: String = ""
    @State private var orbAnimating = false

    private let defaultSuggestions = [
        "Tổng hợp công việc sắp đến hạn",
        "Chiều nay có phòng họp nào trống?",
        "Thiết bị thí nghiệm nào đang rảnh hôm nay?"
    ]

    var body: some View {
        NavigationStack {
            GeometryReader { geo in
                VStack(spacing: 0) {
                    modeHeaderStrip
                        .frame(width: geo.size.width)

                    Picker("Chế độ giao tiếp", selection: $selectedMode) {
                        Text("Chat chữ (Text)").tag("text")
                        Text("Đàm thoại (Mic ⇄ Loa)").tag("speech")
                    }
                    .pickerStyle(.segmented)
                    .padding(.horizontal, 14)
                    .padding(.vertical, 8)
                    .onChange(of: selectedMode) { nextMode in
                        if nextMode == "text" && speechEngine.isLiveModeActive {
                            speechEngine.stopAll()
                        }
                    }

                    if let err = errorMessage, !err.isEmpty {
                        errorBanner(err)
                            .padding(.horizontal, 14)
                            .padding(.bottom, 6)
                    } else if case .error(let voiceErr) = speechEngine.state {
                        errorBanner(voiceErr)
                            .padding(.horizontal, 14)
                            .padding(.bottom, 6)
                    }

                    if selectedMode == "text" {
                        textChatSection(width: geo.size.width)
                    } else {
                        speechConversationSection(width: geo.size.width)
                    }
                }
                .frame(width: geo.size.width, height: geo.size.height)
                .background(AppTheme.background)
            }
            .navigationTitle("Trợ lý AI UTT-Smart")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .navigationBarLeading) {
                    StatusPill(text: "Chỉ đọc", color: AppTheme.info)
                }
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button("Đóng") {
                        speechEngine.stopAll()
                        dismiss()
                    }
                    .foregroundColor(AppTheme.primary)
                    .fontWeight(.bold)
                }
            }
            .task {
                await onReloadVocabulary()
            }
            .onAppear {
                withAnimation(.easeInOut(duration: 1.0).repeatForever(autoreverses: true)) {
                    orbAnimating = true
                }
            }
        }
    }

    private var modeHeaderStrip: some View {
        HStack(spacing: 8) {
            Image(systemName: "shield.lefthalf.filled")
                .font(.caption)
                .foregroundColor(AppTheme.info)
            Text(llmConfigured ? "AI: \(configuredModel)" : "AI chưa kết nối (trả lời từ dữ liệu)")
                .font(.caption.weight(.semibold))
                .foregroundColor(llmConfigured ? AppTheme.success : AppTheme.warning)
                .lineLimit(1)
            Spacer()
            Text("An toàn • Không sửa DB")
                .font(.caption2)
                .foregroundColor(AppTheme.textSecondary)
                .lineLimit(1)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 8)
        .background(AppTheme.surface)
    }

    private func errorBanner(_ text: String) -> some View {
        HStack(spacing: 8) {
            Image(systemName: "exclamationmark.triangle.fill")
                .foregroundColor(AppTheme.danger)
            Text(text)
                .font(.caption)
                .foregroundColor(AppTheme.danger)
                .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
        }
        .padding(10)
        .background(AppTheme.danger.opacity(0.14))
        .clipShape(RoundedRectangle(cornerRadius: 10))
    }

    @ViewBuilder
    private func textChatSection(width: CGFloat) -> some View {
        VStack(spacing: 0) {
            ScrollViewReader { proxy in
                ScrollView(.vertical, showsIndicators: true) {
                    LazyVStack(alignment: .leading, spacing: 12) {
                        if messages.isEmpty {
                            welcomeCard
                        }

                        ForEach(messages) { msg in
                            messageRow(msg)
                                .id(msg.id)
                        }

                        if isSending {
                            AiTypingIndicatorBubble()
                                .id("ai-typing-indicator")
                        }
                    }
                    .padding(.horizontal, 14)
                    .padding(.vertical, 12)
                    .frame(width: width, alignment: .leading)
                }
                .onChange(of: messages.count) { _ in
                    withAnimation {
                        if isSending {
                            proxy.scrollTo("ai-typing-indicator", anchor: .bottom)
                        } else if let last = messages.last {
                            proxy.scrollTo(last.id, anchor: .bottom)
                        }
                    }
                }
                .onChange(of: isSending) { sendingNow in
                    if sendingNow {
                        withAnimation {
                            proxy.scrollTo("ai-typing-indicator", anchor: .bottom)
                        }
                    }
                }
            }

            suggestionStrip

            HStack(spacing: 8) {
                TextField("Hỏi về công việc, phòng trống, máy lab...", text: $draftText)
                    .textFieldStyle(.plain)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 10)
                    .background(AppTheme.surface)
                    .foregroundColor(AppTheme.textPrimary)
                    .clipShape(RoundedRectangle(cornerRadius: 12))
                    .overlay(
                        RoundedRectangle(cornerRadius: 12)
                            .stroke(AppTheme.border, lineWidth: 1)
                    )
                    .submitLabel(.send)
                    .onSubmit {
                        submitDraft(mode: "text")
                    }

                Button {
                    submitDraft(mode: "text")
                } label: {
                    Image(systemName: "arrow.up.circle.fill")
                        .font(.system(size: 34))
                        .foregroundColor(draftText.trimmingCharacters(in: .whitespaces).isEmpty || isSending ? AppTheme.textSecondary : AppTheme.primary)
                }
                .disabled(draftText.trimmingCharacters(in: .whitespaces).isEmpty || isSending)
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 10)
            .background(AppTheme.surface)
        }
    }

    @ViewBuilder
    private func speechConversationSection(width: CGFloat) -> some View {
        let lastAssistant = messages.last(where: { $0.role == "assistant" })

        VStack(spacing: 0) {
            ScrollView(.vertical, showsIndicators: true) {
                VStack(spacing: 16) {
                    Spacer(minLength: 10)

                    Button {
                        switch speechEngine.state {
                        case .speaking:
                            speechEngine.interruptSpeakingAndListen()
                        case .listening, .processing:
                            speechEngine.stopAll()
                        case .idle, .error:
                            speechEngine.startLiveConversation()
                        }
                    } label: {
                        ZStack {
                            if speechEngine.state == .listening || speechEngine.state == .speaking {
                                Circle()
                                    .fill((speechEngine.state == .speaking ? AppTheme.primary : AppTheme.info).opacity(orbAnimating ? 0.14 : 0.34))
                                    .frame(width: 150, height: 150)
                                    .scaleEffect(orbAnimating ? 1.08 : 0.92)
                            }

                            Circle()
                                .fill(
                                    LinearGradient(
                                        colors: speechEngine.state == .speaking
                                            ? [AppTheme.primary, Color(red: 0.918, green: 0.345, blue: 0.047)]
                                            : speechEngine.state == .listening
                                            ? [AppTheme.info, Color(red: 0.145, green: 0.388, blue: 0.922)]
                                            : [AppTheme.surfaceElevated, AppTheme.surface],
                                        startPoint: .topLeading,
                                        endPoint: .bottomTrailing
                                    )
                                )
                                .frame(width: 116, height: 116)
                                .overlay(
                                    Circle()
                                        .stroke(Color.white.opacity(0.22), lineWidth: 2)
                                )
                                .shadow(color: AppTheme.info.opacity(0.32), radius: 14, x: 0, y: 6)

                            Image(systemName: orbIconName)
                                .font(.system(size: 40, weight: .bold))
                                .foregroundColor(.white)
                        }
                    }
                    .buttonStyle(.plain)

                    VStack(spacing: 5) {
                        Text(voiceStatusTitle)
                            .font(.headline.weight(.bold))
                            .foregroundColor(.white)
                            .multilineTextAlignment(.center)
                        Text(speechEngine.isLiveModeActive
                             ? "Ngừng nói 1.8 giây tự gửi • Tự nghe lại sau khi đọc xong"
                             : "Chạm micro để bắt đầu hỏi đáp tiếng Việt qua loa")
                            .font(.caption)
                            .foregroundColor(AppTheme.textSecondary)
                            .multilineTextAlignment(.center)
                    }
                    .padding(.horizontal, 20)

                    if !speechEngine.liveTranscript.isEmpty {
                        VStack(alignment: .leading, spacing: 6) {
                            Text("ĐANG NGHE ĐƯỢC:")
                                .font(.caption2.weight(.bold))
                                .foregroundColor(AppTheme.info)
                            Text(speechEngine.liveTranscript)
                                .font(.subheadline)
                                .foregroundColor(.white)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(12)
                        .background(AppTheme.info.opacity(0.14))
                        .overlay(
                            RoundedRectangle(cornerRadius: 12)
                                .stroke(AppTheme.info.opacity(0.4), lineWidth: 1)
                        )
                        .clipShape(RoundedRectangle(cornerRadius: 12))
                    }

                    HStack(spacing: 10) {
                        if speechEngine.state == .listening && !speechEngine.liveTranscript.isEmpty {
                            Button {
                                speechEngine.commitCurrentTranscriptNow()
                            } label: {
                                Label("Gửi ngay", systemImage: "paperplane.fill")
                                    .font(.caption.weight(.bold))
                                    .padding(.horizontal, 14)
                                    .padding(.vertical, 9)
                                    .background(AppTheme.primary)
                                    .foregroundColor(.white)
                                    .clipShape(Capsule())
                            }
                        }

                        if speechEngine.state == .speaking {
                            Button {
                                speechEngine.interruptSpeakingAndListen()
                            } label: {
                                Label("Ngắt lời & nói tiếp", systemImage: "mic.fill")
                                    .font(.caption.weight(.bold))
                                    .padding(.horizontal, 14)
                                    .padding(.vertical, 9)
                                    .background(AppTheme.primary.opacity(0.22))
                                    .foregroundColor(AppTheme.primary)
                                    .clipShape(Capsule())
                            }
                        }

                        if speechEngine.isLiveModeActive {
                            Button {
                                speechEngine.stopAll()
                            } label: {
                                Label("Dừng đàm thoại", systemImage: "mic.slash.fill")
                                    .font(.caption.weight(.bold))
                                    .padding(.horizontal, 14)
                                    .padding(.vertical, 9)
                                    .background(AppTheme.danger.opacity(0.2))
                                    .foregroundColor(AppTheme.danger)
                                    .clipShape(Capsule())
                            }
                        }
                    }

                    if let last = lastAssistant {
                        VStack(alignment: .leading, spacing: 8) {
                            HStack {
                                Text("PHẢN HỒI GẦN NHẤT")
                                    .font(.caption2.weight(.bold))
                                    .foregroundColor(AppTheme.info)
                                Spacer()
                                Button {
                                    if speechEngine.speakingReplyId == last.id {
                                        speechEngine.stopSpeakingOnly()
                                    } else {
                                        speechEngine.speak(
                                            text: last.spokenText ?? last.text,
                                            replyId: last.id,
                                            continueLiveAfter: false
                                        )
                                    }
                                } label: {
                                    Label(
                                        speechEngine.speakingReplyId == last.id ? "Dừng" : "Nghe lại",
                                        systemImage: speechEngine.speakingReplyId == last.id ? "speaker.slash.fill" : "speaker.wave.2.fill"
                                    )
                                    .font(.caption2.weight(.bold))
                                    .foregroundColor(AppTheme.info)
                                }
                            }
                            Text(last.text)
                                .font(.subheadline)
                                .foregroundColor(AppTheme.textPrimary)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        .padding(12)
                        .background(AppTheme.surface)
                        .clipShape(RoundedRectangle(cornerRadius: 14))
                    }
                }
                .padding(.horizontal, 14)
                .padding(.bottom, 14)
                .frame(width: width)
            }

            HStack(spacing: 8) {
                TextField("Hoặc gõ câu hỏi để nghe trả lời...", text: $draftText)
                    .textFieldStyle(.plain)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 10)
                    .background(AppTheme.surface)
                    .foregroundColor(AppTheme.textPrimary)
                    .clipShape(RoundedRectangle(cornerRadius: 12))
                    .onSubmit {
                        submitDraft(mode: "speech")
                    }

                Button {
                    submitDraft(mode: "speech")
                } label: {
                    Image(systemName: "waveform.and.mic")
                        .font(.system(size: 18, weight: .bold))
                        .padding(10)
                        .background(AppTheme.primary)
                        .foregroundColor(.white)
                        .clipShape(Circle())
                }
                .disabled(draftText.trimmingCharacters(in: .whitespaces).isEmpty || isSending)
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 10)
            .background(AppTheme.surface)
        }
    }

    private var welcomeCard: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("Xin chào \(auth.currentUser?.displayName ?? "bạn")")
                .font(.headline.weight(.bold))
                .foregroundColor(AppTheme.info)
            Text("Tôi có thể tổng hợp công việc sắp đến hạn, tra phòng họp trống, tìm thiết bị thí nghiệm rảnh và xem lịch cá nhân của bạn theo thời gian thực.")
                .font(.subheadline)
                .foregroundColor(AppTheme.textSecondary)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(AppTheme.surface)
        .overlay(
            RoundedRectangle(cornerRadius: 14)
                .stroke(AppTheme.info.opacity(0.32), lineWidth: 1)
        )
        .clipShape(RoundedRectangle(cornerRadius: 14))
    }

    @ViewBuilder
    private func messageRow(_ msg: AiChatDisplayMessage) -> some View {
        let isUser = msg.role == "user"
        VStack(alignment: isUser ? .trailing : .leading, spacing: 6) {
            HStack {
                if isUser { Spacer(minLength: 40) }
                VStack(alignment: .leading, spacing: 6) {
                    Text(msg.text)
                        .font(.subheadline)
                        .foregroundColor(.white)
                        .fixedSize(horizontal: false, vertical: true)

                    if !isUser {
                        HStack {
                            if let model = msg.modelName {
                                Text(model)
                                    .font(.caption2)
                                    .foregroundColor(AppTheme.textSecondary)
                                    .lineLimit(1)
                            }
                            Spacer()
                            Button {
                                if speechEngine.speakingReplyId == msg.id {
                                    speechEngine.stopSpeakingOnly()
                                } else {
                                    speechEngine.speak(
                                        text: msg.spokenText ?? msg.text,
                                        replyId: msg.id,
                                        continueLiveAfter: false
                                    )
                                }
                            } label: {
                                Label(
                                    speechEngine.speakingReplyId == msg.id ? "Dừng đọc" : "Đọc loa",
                                    systemImage: speechEngine.speakingReplyId == msg.id ? "speaker.slash.fill" : "speaker.wave.2.fill"
                                )
                                .font(.caption2.weight(.bold))
                                .padding(.horizontal, 8)
                                .padding(.vertical, 4)
                                .background(AppTheme.info.opacity(0.16))
                                .foregroundColor(AppTheme.info)
                                .clipShape(Capsule())
                            }
                        }
                    }
                }
                .padding(12)
                .background(isUser ? AppTheme.primary : AppTheme.surface)
                .overlay(
                    RoundedRectangle(cornerRadius: 15)
                        .stroke(isUser ? Color.clear : AppTheme.border, lineWidth: 1)
                )
                .clipShape(RoundedRectangle(cornerRadius: 15))
                if !isUser { Spacer(minLength: 28) }
            }

            if !msg.cards.isEmpty {
                ForEach(msg.cards) { card in
                    HStack(spacing: 10) {
                        RoundedRectangle(cornerRadius: 3)
                            .fill(toneColor(card.tone))
                            .frame(width: 4)
                        VStack(alignment: .leading, spacing: 3) {
                            HStack {
                                Text(card.title)
                                    .font(.caption.weight(.bold))
                                    .foregroundColor(.white)
                                    .lineLimit(2)
                                Spacer()
                                StatusPill(text: card.badge, color: toneColor(card.tone))
                            }
                            Text(card.subtitle)
                                .font(.caption2)
                                .foregroundColor(AppTheme.textSecondary)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }
                    .padding(10)
                    .background(AppTheme.surface)
                    .clipShape(RoundedRectangle(cornerRadius: 12))
                }
            }
        }
    }

    private var suggestionStrip: some View {
        let chips = messages.last(where: { $0.role == "assistant" })?.suggestions ?? defaultSuggestions
        return ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(chips, id: \.self) { chip in
                    Button {
                        Task {
                            await onSendQuestion(chip, "text")
                        }
                    } label: {
                        Text(chip)
                            .font(.caption.weight(.semibold))
                            .foregroundColor(AppTheme.info)
                            .padding(.horizontal, 11)
                            .padding(.vertical, 6)
                            .background(AppTheme.surfaceElevated)
                            .clipShape(Capsule())
                    }
                    .disabled(isSending)
                }
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 7)
        }
        .background(AppTheme.background)
    }

    private var orbIconName: String {
        switch speechEngine.state {
        case .listening: return "mic.fill"
        case .processing: return "ellipsis"
        case .speaking: return "speaker.wave.3.fill"
        case .idle, .error: return "mic.slash.fill"
        }
    }

    private var voiceStatusTitle: String {
        switch speechEngine.state {
        case .listening: return "Đang lắng nghe bạn nói..."
        case .processing: return "Đang tổng hợp dữ liệu..."
        case .speaking: return "Đang đọc câu trả lời ra loa"
        case .idle: return "Chạm micro để bắt đầu đàm thoại"
        case .error: return "Tạm dừng micro"
        }
    }

    private func toneColor(_ tone: String) -> Color {
        switch tone {
        case "rose": return AppTheme.danger
        case "emerald": return AppTheme.success
        case "amber": return AppTheme.warning
        case "blue": return AppTheme.info
        default: return AppTheme.primary
        }
    }

    private func submitDraft(mode: String) {
        let clean = draftText.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !clean.isEmpty, !isSending else { return }
        draftText = ""
        Task {
            await onSendQuestion(clean, mode)
        }
    }
}
