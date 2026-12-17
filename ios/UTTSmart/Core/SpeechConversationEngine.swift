import AVFoundation
import Foundation
import Speech

enum VoiceConversationState: Equatable {
    case idle
    case listening
    case processing
    case speaking
    case error(String)

    var isBusy: Bool {
        switch self {
        case .listening, .processing, .speaking:
            return true
        case .idle, .error:
            return false
        }
    }
}

@MainActor
final class SpeechConversationEngine: NSObject, ObservableObject, AVSpeechSynthesizerDelegate {
    @Published var state: VoiceConversationState = .idle
    @Published var liveTranscript: String = ""
    @Published var isLiveModeActive: Bool = false
    @Published var speakingReplyId: String? = nil

    var contextualStrings: [String] = []
    var onFinalTranscript: ((String) async -> Void)?

    private let speechRecognizer = SFSpeechRecognizer(locale: Locale(identifier: "vi-VN"))
    private let synthesizer = AVSpeechSynthesizer()
    private let audioEngine = AVAudioEngine()
    private var recognitionRequest: SFSpeechAudioBufferRecognitionRequest?
    private var recognitionTask: SFSpeechRecognitionTask?
    private var hasInstalledTap = false

    private var silenceTimer: Timer?
    private var maxUtteranceTimer: Timer?
    private var interruptionObserver: NSObjectProtocol?
    private var isCommittingUtterance = false
    private var lastSubmittedUtterance = ""
    private var currentUtteranceToken = UUID()

    override init() {
        super.init()
        synthesizer.delegate = self
        interruptionObserver = NotificationCenter.default.addObserver(
            forName: AVAudioSession.interruptionNotification,
            object: AVAudioSession.sharedInstance(),
            queue: .main
        ) { [weak self] _ in
            Task { @MainActor [weak self] in
                self?.stopAll()
            }
        }
    }

    deinit {
        if let observer = interruptionObserver {
            NotificationCenter.default.removeObserver(observer)
        }
    }

    func startLiveConversation() {
        stopSpeakingOnly()
        isLiveModeActive = true
        Task {
            let granted = await requestVoicePermissions()
            guard granted else {
                self.isLiveModeActive = false
                self.state = .error("Vui lòng cấp quyền Micro và Nhận diện giọng nói trong Cài đặt.")
                return
            }
            if self.isLiveModeActive {
                self.beginListening()
            }
        }
    }

    func stopAll() {
        isLiveModeActive = false
        stopListeningOnly()
        stopSpeakingOnly()
        liveTranscript = ""
        state = .idle
    }

    func commitCurrentTranscriptNow() {
        let clean = liveTranscript.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !clean.isEmpty, !isCommittingUtterance else { return }
        submitCapturedTranscript(clean)
    }

    func interruptSpeakingAndListen() {
        stopSpeakingOnly()
        if isLiveModeActive {
            beginListening()
        }
    }

    func speak(text: String, replyId: String, continueLiveAfter: Bool) {
        let clean = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !clean.isEmpty else {
            if continueLiveAfter && isLiveModeActive {
                beginListening()
            } else if !isLiveModeActive {
                state = .idle
            }
            return
        }

        stopListeningOnly()
        if synthesizer.isSpeaking {
            synthesizer.stopSpeaking(at: .immediate)
        }

        configureAudioSessionForPlayback(allowMicMix: continueLiveAfter)
        speakingReplyId = replyId
        state = .speaking

        let utterance = AVSpeechUtterance(string: clean)
        utterance.voice = selectVietnameseVoice()
        utterance.rate = AVSpeechUtteranceDefaultSpeechRate * 1.04
        utterance.pitchMultiplier = 1.0
        utterance.volume = 1.0
        synthesizer.speak(utterance)
    }

    func stopSpeakingOnly() {
        if synthesizer.isSpeaking {
            synthesizer.stopSpeaking(at: .immediate)
        }
        speakingReplyId = nil
        if !isLiveModeActive && state == .speaking {
            state = .idle
        }
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        Task { @MainActor [weak self] in
            self?.handleSpeechFinished()
        }
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) {
        Task { @MainActor [weak self] in
            self?.speakingReplyId = nil
        }
    }

    private func handleSpeechFinished() {
        speakingReplyId = nil
        guard isLiveModeActive else {
            if state == .speaking {
                state = .idle
            }
            return
        }

        // Brief anti-echo cooldown before reopening the microphone
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { [weak self] in
            guard let self = self, self.isLiveModeActive, !self.synthesizer.isSpeaking else { return }
            self.beginListening()
        }
    }

    private func requestVoicePermissions() async -> Bool {
        let speechAllowed = await withCheckedContinuation { continuation in
            let current = SFSpeechRecognizer.authorizationStatus()
            if current == .authorized {
                continuation.resume(returning: true)
                return
            }
            if current == .denied || current == .restricted {
                continuation.resume(returning: false)
                return
            }
            SFSpeechRecognizer.requestAuthorization { status in
                continuation.resume(returning: status == .authorized)
            }
        }
        guard speechAllowed else { return false }

        return await withCheckedContinuation { continuation in
            let session = AVAudioSession.sharedInstance()
            switch session.recordPermission {
            case .granted:
                continuation.resume(returning: true)
            case .denied:
                continuation.resume(returning: false)
            case .undetermined:
                session.requestRecordPermission { granted in
                    continuation.resume(returning: granted)
                }
            @unknown default:
                continuation.resume(returning: false)
            }
        }
    }

    private func configureAudioSessionForListening() -> Bool {
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(
                .playAndRecord,
                mode: .voiceChat,
                options: [.defaultToSpeaker, .allowBluetooth, .allowBluetoothA2DP, .duckOthers]
            )
            try session.setActive(true, options: .notifyOthersOnDeactivation)
            return true
        } catch {
            state = .error("Không thể cấu hình Micro: \(error.localizedDescription)")
            return false
        }
    }

    private func configureAudioSessionForPlayback(allowMicMix: Bool) {
        let session = AVAudioSession.sharedInstance()
        do {
            if allowMicMix {
                try session.setCategory(
                    .playAndRecord,
                    mode: .voiceChat,
                    options: [.defaultToSpeaker, .allowBluetooth, .allowBluetoothA2DP, .duckOthers]
                )
            } else {
                try session.setCategory(
                    .playback,
                    mode: .spokenAudio,
                    options: [.duckOthers]
                )
            }
            try session.setActive(true)
        } catch {
            // Keep going silently with default audio routing
        }
    }

    private func selectVietnameseVoice() -> AVSpeechSynthesisVoice? {
        let viVoices = AVSpeechSynthesisVoice.speechVoices().filter { $0.language.lowercased().hasPrefix("vi") }
        if let enhanced = viVoices.first(where: { $0.quality == .enhanced }) {
            return enhanced
        }
        return viVoices.first ?? AVSpeechSynthesisVoice(language: "vi-VN")
    }

    private func beginListening() {
        stopListeningOnly()

        guard let recognizer = speechRecognizer, recognizer.isAvailable else {
            isLiveModeActive = false
            state = .error("Nhận diện giọng nói tiếng Việt tạm thời chưa sẵn sàng.")
            return
        }

        guard configureAudioSessionForListening() else {
            isLiveModeActive = false
            return
        }

        let request = SFSpeechAudioBufferRecognitionRequest()
        request.shouldReportPartialResults = true
        if !contextualStrings.isEmpty {
            request.contextualStrings = Array(contextualStrings.prefix(100))
        }
        recognitionRequest = request

        let inputNode = audioEngine.inputNode
        let recordingFormat = inputNode.outputFormat(forBus: 0)
        guard recordingFormat.channelCount > 0 else {
            isLiveModeActive = false
            state = .error("Không tìm thấy thiết bị thu âm khả dụng.")
            return
        }

        inputNode.installTap(onBus: 0, bufferSize: 1024, format: recordingFormat) { buffer, _ in
            request.append(buffer)
        }
        hasInstalledTap = true

        audioEngine.prepare()
        do {
            try audioEngine.start()
        } catch {
            stopListeningOnly()
            isLiveModeActive = false
            state = .error("Không thể bật Micro: \(error.localizedDescription)")
            return
        }

        liveTranscript = ""
        isCommittingUtterance = false
        lastSubmittedUtterance = ""
        let token = UUID()
        currentUtteranceToken = token
        state = .listening

        maxUtteranceTimer = Timer.scheduledTimer(withTimeInterval: 45.0, repeats: false) { [weak self] _ in
            Task { @MainActor [weak self] in
                guard let self = self, self.currentUtteranceToken == token else { return }
                let captured = self.liveTranscript.trimmingCharacters(in: .whitespacesAndNewlines)
                if !captured.isEmpty {
                    self.submitCapturedTranscript(captured)
                } else {
                    self.beginListening()
                }
            }
        }

        recognitionTask = recognizer.recognitionTask(with: request) { [weak self] result, error in
            Task { @MainActor [weak self] in
                guard let self = self, self.currentUtteranceToken == token else { return }

                if let result = result {
                    let transcript = result.bestTranscription.formattedString
                        .trimmingCharacters(in: .whitespacesAndNewlines)
                    if !transcript.isEmpty {
                        self.liveTranscript = transcript
                        self.scheduleSilenceCommit(for: transcript, token: token)
                    }
                    if result.isFinal && !transcript.isEmpty {
                        self.submitCapturedTranscript(transcript)
                        return
                    }
                }

                if error != nil && self.isLiveModeActive && !self.isCommittingUtterance {
                    let buffered = self.liveTranscript.trimmingCharacters(in: .whitespacesAndNewlines)
                    if !buffered.isEmpty {
                        self.submitCapturedTranscript(buffered)
                    } else {
                        DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { [weak self] in
                            guard let self = self, self.isLiveModeActive, self.state == .listening else { return }
                            self.beginListening()
                        }
                    }
                }
            }
        }
    }

    private func scheduleSilenceCommit(for text: String, token: UUID) {
        silenceTimer?.invalidate()
        silenceTimer = Timer.scheduledTimer(withTimeInterval: 1.8, repeats: false) { [weak self] _ in
            Task { @MainActor [weak self] in
                guard let self = self,
                      self.currentUtteranceToken == token,
                      self.state == .listening else { return }
                self.submitCapturedTranscript(text)
            }
        }
    }

    private func submitCapturedTranscript(_ raw: String) {
        let clean = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !clean.isEmpty, !isCommittingUtterance, clean != lastSubmittedUtterance else { return }

        isCommittingUtterance = true
        lastSubmittedUtterance = clean
        stopListeningOnly()
        liveTranscript = ""
        state = .processing

        Task { [weak self] in
            guard let self = self else { return }
            await self.onFinalTranscript?(clean)
        }
    }

    private func stopListeningOnly() {
        silenceTimer?.invalidate()
        silenceTimer = nil
        maxUtteranceTimer?.invalidate()
        maxUtteranceTimer = nil
        currentUtteranceToken = UUID()

        recognitionTask?.cancel()
        recognitionTask = nil
        recognitionRequest?.endAudio()
        recognitionRequest = nil

        if audioEngine.isRunning {
            audioEngine.stop()
        }
        if hasInstalledTap {
            audioEngine.inputNode.removeTap(onBus: 0)
            hasInstalledTap = false
        }
    }
}
