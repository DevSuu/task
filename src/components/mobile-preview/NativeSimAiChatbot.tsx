"use client";

import {
  ArrowLeftRight,
  Bot,
  MessageSquare,
  Mic,
  MicOff,
  Send,
  ShieldCheck,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { simRequest } from "./api";
import styles from "./iphone-simulator.module.css";
import { SimApiTraceItem, SimUser } from "./types";

interface AiChatCard {
  id: string;
  kind: "task" | "room" | "machine" | "schedule" | "summary";
  title: string;
  subtitle: string;
  badge: string;
  tone: "orange" | "blue" | "emerald" | "amber" | "rose";
}

interface AiChatResponsePayload {
  replyId: string;
  displayText: string;
  spokenText: string;
  cards: AiChatCard[];
  suggestions: string[];
  providerMode: "llm" | "local_fallback";
  modelName: string;
  generatedAt: string;
}

interface ChatMessageItem {
  id: string;
  role: "user" | "assistant";
  text: string;
  spokenText?: string;
  cards?: AiChatCard[];
  suggestions?: string[];
  providerMode?: "llm" | "local_fallback";
  modelName?: string;
}

type VoiceLoopState = "idle" | "listening" | "thinking" | "speaking";

interface BrowserSpeechRecognitionAlternative {
  transcript: string;
  confidence: number;
}

interface BrowserSpeechRecognitionResult {
  isFinal: boolean;
  length: number;
  [index: number]: BrowserSpeechRecognitionAlternative;
}

interface BrowserSpeechRecognitionEvent {
  resultIndex: number;
  results: ArrayLike<BrowserSpeechRecognitionResult>;
}

interface BrowserSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type BrowserSpeechCtor = new () => BrowserSpeechRecognition;

const DEFAULT_SUGGESTIONS = [
  "Tổng hợp công việc sắp đến hạn",
  "Chiều nay có phòng họp nào trống?",
  "Thiết bị thí nghiệm nào đang rảnh hôm nay?",
];

const CARD_TONE_COLOR: Record<AiChatCard["tone"], string> = {
  orange: "#f97316",
  blue: "#38bdf8",
  emerald: "#34d399",
  amber: "#fbbf24",
  rose: "#f87171",
};

function pickVietnameseVoice(): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  return (
    voices.find((v) => v.lang.toLowerCase() === "vi-vn" && /natural|neural|hoaimy|namminh/i.test(v.name)) ||
    voices.find((v) => v.lang.toLowerCase().startsWith("vi")) ||
    null
  );
}

export function NativeSimAiChatbot({
  token,
  currentUser,
  onTrace,
  externalOpenSignal = 0,
}: {
  token: string;
  currentUser: SimUser;
  onTrace: (item: SimApiTraceItem) => void;
  externalOpenSignal?: number;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [dockLeft, setDockLeft] = useState(false);
  const [bubbleBottom, setBubbleBottom] = useState(142);
  const [dragDelta, setDragDelta] = useState<{ x: number; y: number } | null>(null);
  const [mode, setMode] = useState<"text" | "speech">("text");

  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [llmStatus, setLlmStatus] = useState<{ configured: boolean; model: string }>({
    configured: false,
    model: "muse",
  });

  // Voice / Speech-to-Speech states
  const [voiceActive, setVoiceActive] = useState(false);
  const [voiceState, setVoiceState] = useState<VoiceLoopState>("idle");
  const [liveTranscript, setLiveTranscript] = useState("");
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [speechSupported, setSpeechSupported] = useState(true);
  const [micSecureContext, setMicSecureContext] = useState(true);

  const messagesRef = useRef<ChatMessageItem[]>([]);
  messagesRef.current = messages;
  const voiceActiveRef = useRef(false);
  voiceActiveRef.current = voiceActive;

  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const silenceTimerRef = useRef<number | null>(null);
  const transcriptBufferRef = useRef("");
  const submittingVoiceRef = useRef(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const dragSessionRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    scaleFactor: number;
    parentWidth: number;
    parentHeight: number;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    if (externalOpenSignal > 0) {
      setIsOpen(true);
    }
  }, [externalOpenSignal]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const win = window as unknown as {
      SpeechRecognition?: BrowserSpeechCtor;
      webkitSpeechRecognition?: BrowserSpeechCtor;
    };
    setSpeechSupported(Boolean(win.SpeechRecognition || win.webkitSpeechRecognition));
    setMicSecureContext(window.isSecureContext);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    void simRequest<{ contextualStrings: string[]; llmConfigured: boolean; model: string }>(
      "/api/ai-chat/vocabulary",
      { token, onTrace }
    )
      .then((res) => {
        setLlmStatus({ configured: res.llmConfigured, model: res.model });
      })
      .catch(() => {
        // Ignore non-fatal status check errors
      });
  }, [isOpen, token, onTrace]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, sending]);

  const clearSilenceTimer = useCallback(() => {
    if (silenceTimerRef.current !== null) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  }, []);

  const stopRecognitionOnly = useCallback(() => {
    clearSilenceTimer();
    const rec = recognitionRef.current;
    if (rec) {
      recognitionRef.current = null;
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.abort();
      } catch {
        // Ignore already stopped recognizer
      }
    }
  }, [clearSilenceTimer]);

  const stopSpeechOutput = useCallback(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingMessageId(null);
  }, []);

  const stopLiveVoiceCompletely = useCallback(() => {
    voiceActiveRef.current = false;
    setVoiceActive(false);
    setVoiceState("idle");
    setLiveTranscript("");
    transcriptBufferRef.current = "";
    submittingVoiceRef.current = false;
    stopRecognitionOnly();
    stopSpeechOutput();
  }, [stopRecognitionOnly, stopSpeechOutput]);

  useEffect(() => {
    return () => {
      stopLiveVoiceCompletely();
    };
  }, [stopLiveVoiceCompletely]);

  const startListeningRef = useRef<() => void>(() => {});

  const speakVietnamese = useCallback(
    (text: string, msgId: string, resumeVoiceLoop: boolean) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        if (resumeVoiceLoop && voiceActiveRef.current) {
          startListeningRef.current();
        }
        return;
      }

      stopRecognitionOnly();
      window.speechSynthesis.cancel();
      setSpeakingMessageId(msgId);
      if (resumeVoiceLoop) {
        setVoiceState("speaking");
      }

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "vi-VN";
      utterance.rate = 1.02;
      const vnVoice = pickVietnameseVoice();
      if (vnVoice) {
        utterance.voice = vnVoice;
      }

      utterance.onend = () => {
        setSpeakingMessageId(null);
        if (resumeVoiceLoop && voiceActiveRef.current) {
          window.setTimeout(() => {
            if (voiceActiveRef.current) {
              startListeningRef.current();
            }
          }, 350);
        } else if (!voiceActiveRef.current) {
          setVoiceState("idle");
        }
      };

      utterance.onerror = () => {
        setSpeakingMessageId(null);
        if (resumeVoiceLoop && voiceActiveRef.current) {
          window.setTimeout(() => {
            if (voiceActiveRef.current) {
              startListeningRef.current();
            }
          }, 350);
        } else {
          setVoiceState("idle");
        }
      };

      window.speechSynthesis.speak(utterance);
    },
    [stopRecognitionOnly]
  );

  const sendQuestion = useCallback(
    async (questionText: string, requestMode: "text" | "speech") => {
      const clean = questionText.trim();
      if (!clean) return;

      const userMsg: ChatMessageItem = {
        id: `u-${Date.now()}`,
        role: "user",
        text: clean,
      };
      const historyPayload = messagesRef.current.slice(-6).map((m) => ({
        role: m.role,
        content: m.text,
      }));

      setMessages((prev) => [...prev, userMsg]);
      setErrorText(null);
      setSending(true);
      if (requestMode === "speech") {
        setVoiceState("thinking");
      }

      try {
        const res = await simRequest<AiChatResponsePayload>("/api/ai-chat/chat", {
          method: "POST",
          token,
          body: {
            message: clean,
            mode: requestMode,
            history: historyPayload,
          },
          onTrace,
        });

        const assistantMsg: ChatMessageItem = {
          id: res.replyId || `a-${Date.now()}`,
          role: "assistant",
          text: res.displayText,
          spokenText: res.spokenText,
          cards: res.cards,
          suggestions: res.suggestions,
          providerMode: res.providerMode,
          modelName: res.modelName,
        };
        setMessages((prev) => [...prev, assistantMsg]);

        if (requestMode === "speech" && voiceActiveRef.current) {
          speakVietnamese(res.spokenText || res.displayText, assistantMsg.id, true);
        } else if (requestMode === "speech") {
          speakVietnamese(res.spokenText || res.displayText, assistantMsg.id, false);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Không thể kết nối Trợ lý AI.";
        setErrorText(msg);
        if (requestMode === "speech" && voiceActiveRef.current) {
          speakVietnamese(`Xin lỗi, ${msg}`, `err-${Date.now()}`, true);
        } else {
          setVoiceState("idle");
        }
      } finally {
        setSending(false);
        submittingVoiceRef.current = false;
      }
    },
    [onTrace, speakVietnamese, token]
  );

  const commitVoiceTranscriptNow = useCallback(() => {
    const captured = transcriptBufferRef.current.trim();
    if (!captured || submittingVoiceRef.current) return;
    submittingVoiceRef.current = true;
    stopRecognitionOnly();
    transcriptBufferRef.current = "";
    setLiveTranscript("");
    void sendQuestion(captured, "speech");
  }, [sendQuestion, stopRecognitionOnly]);

  const startListening = useCallback(() => {
    if (typeof window === "undefined") return;
    const win = window as unknown as {
      SpeechRecognition?: BrowserSpeechCtor;
      webkitSpeechRecognition?: BrowserSpeechCtor;
    };
    const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!window.isSecureContext) {
      setMicSecureContext(false);
      setErrorText(
        "Micro chỉ hoạt động khi mở qua HTTPS hoặc localhost. Hãy mở https://task.i4t.pro.vn/mobile-preview hoặc http://localhost:3005/mobile-preview."
      );
      voiceActiveRef.current = false;
      setVoiceActive(false);
      setVoiceState("idle");
      return;
    }
    if (!Ctor) {
      setSpeechSupported(false);
      setErrorText("Trình duyệt này chưa hỗ trợ Web Speech API. Bạn vẫn có thể gõ câu hỏi và nghe loa.");
      setVoiceActive(false);
      setVoiceState("idle");
      return;
    }

    stopSpeechOutput();
    stopRecognitionOnly();
    transcriptBufferRef.current = "";
    setLiveTranscript("");
    submittingVoiceRef.current = false;

    const rec = new Ctor();
    rec.lang = "vi-VN";
    rec.continuous = true;
    rec.interimResults = true;

    rec.onresult = (event) => {
      let combined = "";
      for (let i = 0; i < event.results.length; i += 1) {
        combined += event.results[i][0]?.transcript || "";
      }
      const trimmed = combined.trim();
      transcriptBufferRef.current = trimmed;
      setLiveTranscript(trimmed);

      clearSilenceTimer();
      if (trimmed.length > 0) {
        silenceTimerRef.current = window.setTimeout(() => {
          commitVoiceTranscriptNow();
        }, 1800);
      }
    };

    rec.onerror = (ev) => {
      if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
        setErrorText("Chưa được cấp quyền Micro trên trình duyệt.");
        stopLiveVoiceCompletely();
        return;
      }
      if (ev.error !== "aborted" && ev.error !== "no-speech") {
        setErrorText(`Lỗi nhận diện giọng nói: ${ev.error}`);
      }
    };

    rec.onend = () => {
      if (voiceActiveRef.current && !submittingVoiceRef.current) {
        if (transcriptBufferRef.current.trim().length > 0) {
          commitVoiceTranscriptNow();
        } else {
          // Restart listening silently if user hasn't spoken yet
          window.setTimeout(() => {
            if (voiceActiveRef.current && recognitionRef.current === null && !submittingVoiceRef.current) {
              startListeningRef.current();
            }
          }, 250);
        }
      }
    };

    recognitionRef.current = rec;
    try {
      setVoiceState("listening");
      rec.start();
    } catch {
      setErrorText("Không thể khởi động Micro trên trình duyệt.");
      stopLiveVoiceCompletely();
    }
  }, [clearSilenceTimer, commitVoiceTranscriptNow, stopLiveVoiceCompletely, stopRecognitionOnly, stopSpeechOutput]);

  startListeningRef.current = startListening;

  const toggleLiveVoice = () => {
    if (voiceActive) {
      stopLiveVoiceCompletely();
    } else {
      setErrorText(null);
      voiceActiveRef.current = true;
      setVoiceActive(true);
      startListening();
    }
  };

  const handleModeSwitch = (nextMode: "text" | "speech") => {
    setMode(nextMode);
    if (nextMode === "text" && voiceActive) {
      stopLiveVoiceCompletely();
    }
  };

  const handleTextSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim() || sending) return;
    const q = draft;
    setDraft("");
    void sendQuestion(q, mode);
  };

  const lastAssistantMsg = [...messages].reverse().find((m) => m.role === "assistant");
  const activeSuggestions = lastAssistantMsg?.suggestions?.length
    ? lastAssistantMsg.suggestions
    : DEFAULT_SUGGESTIONS;

  return (
    <>
      {!isOpen && (
        <button
          type="button"
          title="Kéo để di chuyển • Chạm để mở Trợ lý AI"
          className={`${styles.aiFloatingBubble} ${dockLeft ? styles.aiBubbleLeft : styles.aiBubbleRight} ${
            voiceActive ? styles.aiBubblePulsing : ""
          }`}
          style={{
            bottom: bubbleBottom,
            transform: dragDelta
              ? `translate3d(${dragDelta.x}px, ${dragDelta.y}px, 0) scale(1.06)`
              : undefined,
            transition: dragDelta
              ? "none"
              : "left 0.28s cubic-bezier(0.22, 1, 0.36, 1), right 0.28s cubic-bezier(0.22, 1, 0.36, 1), bottom 0.28s cubic-bezier(0.22, 1, 0.36, 1), transform 0.16s ease",
            touchAction: "none",
          }}
          onPointerDown={(e) => {
            const btn = e.currentTarget;
            const parent = btn.offsetParent as HTMLElement | null;
            const parentRect = parent?.getBoundingClientRect();
            const scaleFactor =
              parent && parentRect && parent.offsetWidth > 0 ? parentRect.width / parent.offsetWidth : 1;
            btn.setPointerCapture(e.pointerId);
            dragSessionRef.current = {
              pointerId: e.pointerId,
              startClientX: e.clientX,
              startClientY: e.clientY,
              scaleFactor: scaleFactor || 1,
              parentWidth: parent?.offsetWidth || 393,
              parentHeight: parent?.offsetHeight || 780,
              moved: false,
            };
          }}
          onPointerMove={(e) => {
            const sess = dragSessionRef.current;
            if (!sess || sess.pointerId !== e.pointerId) return;
            const dx = (e.clientX - sess.startClientX) / sess.scaleFactor;
            const dy = (e.clientY - sess.startClientY) / sess.scaleFactor;
            if (!sess.moved && Math.hypot(dx, dy) > 5) {
              sess.moved = true;
            }
            if (sess.moved) {
              setDragDelta({ x: dx, y: dy });
            }
          }}
          onPointerUp={(e) => {
            const sess = dragSessionRef.current;
            if (!sess || sess.pointerId !== e.pointerId) return;
            dragSessionRef.current = null;
            const dx = (e.clientX - sess.startClientX) / sess.scaleFactor;
            const dy = (e.clientY - sess.startClientY) / sess.scaleFactor;
            setDragDelta(null);

            if (!sess.moved && Math.hypot(dx, dy) <= 6) {
              setIsOpen(true);
              return;
            }

            const bubbleW = 50;
            const startCenterX = dockLeft ? 14 + bubbleW / 2 : sess.parentWidth - 14 - bubbleW / 2;
            const endCenterX = startCenterX + dx;
            const nextBottom = Math.min(Math.max(82, bubbleBottom - dy), sess.parentHeight - 110);
            setDockLeft(endCenterX < sess.parentWidth / 2);
            setBubbleBottom(Math.round(nextBottom));
          }}
          onPointerCancel={() => {
            dragSessionRef.current = null;
            setDragDelta(null);
          }}
        >
          <Bot size={22} strokeWidth={2.3} />
          <span className={styles.aiBubbleTag}>AI</span>
        </button>
      )}

      {isOpen && (
        <div className={styles.pushScreen} style={{ zIndex: 25 }}>
          <div className={styles.navHeader}>
            <div className={styles.navTitleGroup}>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <Sparkles size={15} color="#38bdf8" />
                <h3 className={styles.navTitle} style={{ fontSize: 15 }}>
                  Trợ lý AI UTT-Smart
                </h3>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <span className={styles.aiReadOnlyBadge}>
                  <ShieldCheck size={11} /> Chỉ đọc • An toàn
                </span>
                <span style={{ fontSize: 10, color: llmStatus.configured ? "#34d399" : "#fbbf24", fontWeight: 700 }}>
                  {llmStatus.configured ? `AI: ${llmStatus.model}` : "AI chưa kết nối (trả lời từ dữ liệu)"}
                </span>
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <button
                type="button"
                title="Đổi bên bong bóng AI"
                className={styles.iconCircleBtn}
                onClick={() => setDockLeft((v) => !v)}
              >
                <ArrowLeftRight size={14} />
              </button>
              <button
                type="button"
                title="Đóng Trợ lý AI"
                className={styles.iconCircleBtn}
                onClick={() => {
                  stopLiveVoiceCompletely();
                  setIsOpen(false);
                }}
              >
                <X size={16} />
              </button>
            </div>
          </div>

          <div className={styles.segmentedBar}>
            <button
              type="button"
              className={`${styles.segBtn} ${mode === "text" ? styles.segBtnActive : ""}`}
              onClick={() => handleModeSwitch("text")}
              style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6 }}
            >
              <MessageSquare size={13} />
              Chat chữ (Text)
            </button>
            <button
              type="button"
              className={`${styles.segBtn} ${mode === "speech" ? styles.segBtnActive : ""}`}
              onClick={() => handleModeSwitch("speech")}
              style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6 }}
            >
              <Mic size={13} />
              Đàm thoại (Mic ⇄ Loa)
            </button>
          </div>

          {errorText && (
            <div
              style={{
                margin: "6px 12px 0",
                padding: "7px 10px",
                borderRadius: 10,
                background: "rgba(248, 113, 113, 0.14)",
                border: "1px solid rgba(248, 113, 113, 0.35)",
                color: "#fca5a5",
                fontSize: 11,
              }}
            >
              {errorText}
            </div>
          )}

          {mode === "text" ? (
            <>
              <div ref={scrollRef} className={styles.scrollBody} style={{ paddingBottom: 14 }}>
                {messages.length === 0 && (
                  <div className={styles.card} style={{ borderColor: "rgba(56, 189, 248, 0.28)" }}>
                    <div style={{ fontSize: 13, fontWeight: 800, color: "#38bdf8" }}>
                      Xin chào {currentUser.name || currentUser.email}
                    </div>
                    <div style={{ fontSize: 12, color: "#cbd5e1", lineHeight: 1.45 }}>
                      Tôi có thể tổng hợp công việc sắp đến hạn, tra cứu phòng họp trống, thiết bị thí nghiệm rảnh và
                      lịch cá nhân của bạn theo thời gian thực (chỉ đọc, không sửa dữ liệu).
                    </div>
                  </div>
                )}

                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`${styles.aiMsgRow} ${m.role === "user" ? styles.aiMsgRowUser : styles.aiMsgRowBot}`}
                  >
                    <div
                      className={`${styles.aiMsgBubble} ${
                        m.role === "user" ? styles.aiMsgBubbleUser : styles.aiMsgBubbleBot
                      }`}
                    >
                      <div style={{ whiteSpace: "pre-wrap", fontSize: 12.5, lineHeight: 1.45 }}>{m.text}</div>

                      {m.role === "assistant" && (
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 6 }}>
                          <span style={{ fontSize: 10, color: "#64748b" }}>{m.modelName}</span>
                          <button
                            type="button"
                            className={styles.aiSpeakMiniBtn}
                            onClick={() => {
                              if (speakingMessageId === m.id) {
                                stopSpeechOutput();
                              } else {
                                speakVietnamese(m.spokenText || m.text, m.id, false);
                              }
                            }}
                          >
                            {speakingMessageId === m.id ? <VolumeX size={12} /> : <Volume2 size={12} />}
                            {speakingMessageId === m.id ? "Dừng đọc" : "Đọc loa"}
                          </button>
                        </div>
                      )}
                    </div>

                    {m.cards && m.cards.length > 0 && (
                      <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 4 }}>
                        {m.cards.map((card) => (
                          <div
                            key={card.id}
                            className={styles.card}
                            style={{
                              padding: "9px 11px",
                              gap: 4,
                              borderLeft: `3px solid ${CARD_TONE_COLOR[card.tone]}`,
                            }}
                          >
                            <div style={{ display: "flex", justifyContent: "space-between", gap: 6, alignItems: "center" }}>
                              <strong style={{ fontSize: 12, color: "#f8fafc" }}>{card.title}</strong>
                              <span
                                className={styles.pill}
                                style={{
                                  fontSize: 10,
                                  padding: "2px 7px",
                                  color: CARD_TONE_COLOR[card.tone],
                                  background: "rgba(255,255,255,0.06)",
                                }}
                              >
                                {card.badge}
                              </span>
                            </div>
                            <div style={{ fontSize: 11, color: "#94a3b8" }}>{card.subtitle}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}

                {sending && (
                  <div className={`${styles.aiMsgRow} ${styles.aiMsgRowBot}`}>
                    <div className={styles.aiTypingBubble} aria-label="AI đang soạn tin nhắn">
                      <span className={styles.aiTypingDot} />
                      <span className={styles.aiTypingDot} />
                      <span className={styles.aiTypingDot} />
                    </div>
                  </div>
                )}
              </div>

              <div className={styles.chipRow} style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}>
                {activeSuggestions.map((sug) => (
                  <button
                    key={sug}
                    type="button"
                    className={styles.stagePill}
                    style={{ fontSize: 11, minHeight: 30, padding: "4px 10px" }}
                    disabled={sending}
                    onClick={() => void sendQuestion(sug, "text")}
                  >
                    {sug}
                  </button>
                ))}
              </div>

              <form onSubmit={handleTextSubmit} className={styles.chatComposer}>
                <input
                  className={styles.simInput}
                  style={{ minHeight: 38 }}
                  placeholder="Hỏi về công việc, phòng trống, máy lab..."
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  disabled={sending}
                />
                <button
                  type="submit"
                  className={`${styles.iconCircleBtn} ${styles.iconBtnPrimary}`}
                  disabled={sending || !draft.trim()}
                >
                  <Send size={15} />
                </button>
              </form>
            </>
          ) : (
            <div className={styles.scrollBody} style={{ paddingBottom: 16, justifyContent: "space-between" }}>
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, paddingTop: 10 }}>
                <button
                  type="button"
                  onClick={() => {
                    if (voiceState === "speaking") {
                      stopSpeechOutput();
                      if (voiceActiveRef.current) startListening();
                    } else {
                      toggleLiveVoice();
                    }
                  }}
                  className={`${styles.aiVoiceOrb} ${
                    voiceState === "listening"
                      ? styles.aiVoiceOrbListening
                      : voiceState === "speaking"
                      ? styles.aiVoiceOrbSpeaking
                      : ""
                  }`}
                >
                  {voiceState === "speaking" ? (
                    <Volume2 size={38} />
                  ) : voiceActive ? (
                    <Mic size={38} />
                  ) : (
                    <MicOff size={34} />
                  )}
                </button>

                <div style={{ textAlign: "center" }}>
                  <div style={{ fontSize: 15, fontWeight: 800, color: "#fff" }}>
                    {voiceState === "listening" && "Đang lắng nghe bạn nói..."}
                    {voiceState === "thinking" && "Đang tổng hợp dữ liệu..."}
                    {voiceState === "speaking" && "Đang đọc câu trả lời ra loa"}
                    {voiceState === "idle" && "Chạm micro để bắt đầu đàm thoại"}
                  </div>
                  <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 4 }}>
                    {voiceActive
                      ? "Ngừng nói 1.8 giây hệ thống tự gửi • Tự mở lại mic sau khi đọc xong"
                      : "Hỗ trợ hỏi đáp nối tiếp rảnh tay bằng tiếng Việt"}
                  </div>
                </div>

                {liveTranscript && (
                  <div
                    className={styles.card}
                    style={{ width: "100%", borderColor: "rgba(56, 189, 248, 0.45)", background: "rgba(56,189,248,0.1)" }}
                  >
                    <div style={{ fontSize: 10, fontWeight: 800, color: "#38bdf8" }}>ĐANG NGHE ĐƯỢC:</div>
                    <div style={{ fontSize: 13, color: "#fff" }}>{liveTranscript}</div>
                  </div>
                )}

                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
                  {voiceState === "listening" && liveTranscript.trim().length > 0 && (
                    <button
                      type="button"
                      className={`${styles.iconBtn} ${styles.iconBtnPrimary}`}
                      onClick={commitVoiceTranscriptNow}
                    >
                      <Send size={13} /> Gửi câu này ngay
                    </button>
                  )}
                  {voiceState === "speaking" && (
                    <button
                      type="button"
                      className={styles.iconBtn}
                      style={{ background: "rgba(249,115,22,0.2)", borderColor: "#f97316", color: "#fed7aa" }}
                      onClick={() => {
                        stopSpeechOutput();
                        if (voiceActiveRef.current) startListening();
                      }}
                    >
                      <Mic size={13} /> Ngắt lời & nói tiếp
                    </button>
                  )}
                  {voiceActive && (
                    <button
                      type="button"
                      className={styles.iconBtn}
                      style={{ background: "rgba(248,113,113,0.18)", borderColor: "#f87171", color: "#fecaca" }}
                      onClick={stopLiveVoiceCompletely}
                    >
                      <MicOff size={13} /> Dừng đàm thoại
                    </button>
                  )}
                </div>

                {!speechSupported && (
                  <div style={{ fontSize: 11, color: "#fbbf24", textAlign: "center" }}>
                    Trình duyệt hiện tại không hỗ trợ nhận diện Mic. Hãy dùng Chrome/Edge hoặc iPhone app.
                  </div>
                )}

                {speechSupported && !micSecureContext && (
                  <div style={{ fontSize: 11, color: "#fbbf24", textAlign: "center" }}>
                    Đang mở qua HTTP thường nên trình duyệt chặn Micro. Hãy mở qua HTTPS hoặc localhost.
                  </div>
                )}
              </div>

              {lastAssistantMsg && (
                <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 10 }}>
                  <div className={styles.card}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <strong style={{ fontSize: 11, color: "#38bdf8" }}>TRẢ LỜI GẦN NHẤT</strong>
                      <button
                        type="button"
                        className={styles.aiSpeakMiniBtn}
                        onClick={() => speakVietnamese(lastAssistantMsg.spokenText || lastAssistantMsg.text, lastAssistantMsg.id, false)}
                      >
                        <Volume2 size={12} /> Nghe lại
                      </button>
                    </div>
                    <div style={{ fontSize: 12, color: "#e2e8f0", whiteSpace: "pre-wrap", lineHeight: 1.45 }}>
                      {lastAssistantMsg.text}
                    </div>
                  </div>
                </div>
              )}

              <form onSubmit={handleTextSubmit} className={styles.chatComposer} style={{ margin: "10px -12px -16px" }}>
                <input
                  className={styles.simInput}
                  style={{ minHeight: 36 }}
                  placeholder="Hoặc gõ nhanh câu hỏi để nghe trả lời..."
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  disabled={sending}
                />
                <button
                  type="submit"
                  className={`${styles.iconCircleBtn} ${styles.iconBtnPrimary}`}
                  disabled={sending || !draft.trim()}
                >
                  <Send size={14} />
                </button>
              </form>
            </div>
          )}
        </div>
      )}
    </>
  );
}
