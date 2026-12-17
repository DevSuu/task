export type AiChatMode = "text" | "speech";

export interface AiChatHistoryTurn {
  role: "user" | "assistant";
  content: string;
}

export interface AiChatCard {
  id: string;
  kind: "task" | "room" | "machine" | "schedule" | "summary";
  title: string;
  subtitle: string;
  badge: string;
  tone: "orange" | "blue" | "emerald" | "amber" | "rose";
}

export interface AiChatResponsePayload {
  replyId: string;
  displayText: string;
  spokenText: string;
  cards: AiChatCard[];
  suggestions: string[];
  providerMode: "llm" | "local_fallback";
  modelName: string;
  generatedAt: string;
}

export interface AiVocabularyResponse {
  contextualStrings: string[];
  llmConfigured: boolean;
  model: string;
}

export interface VietnamTimeWindow {
  dateStr: string;
  labelVi: string;
  startsAt: Date;
  endsAt: Date;
  hasExplicitTime: boolean;
  minCapacity?: number;
}
