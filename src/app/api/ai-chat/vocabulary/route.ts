import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { checkLlmReachable, isLlmConfigured, resolveAiConfig } from "@/lib/ai-chat/llm-client";
import { getVocabularyForUser } from "@/lib/ai-chat/readonly-queries";

export async function GET(request: Request) {
  try {
    const user = await getCurrentUser(request);
    if (!user) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    const cfg = resolveAiConfig();
    const [contextualStrings, llmReachable] = await Promise.all([
      getVocabularyForUser(user.id),
      checkLlmReachable(cfg),
    ]);

    return NextResponse.json({
      contextualStrings,
      // Kept for backward compatibility with iOS 2.1.0: "configured" now also means "reachable".
      llmConfigured: isLlmConfigured(cfg) && llmReachable,
      llmReachable,
      model: cfg.model,
    });
  } catch (error) {
    console.error("GET /api/ai-chat/vocabulary error:", error);
    return NextResponse.json({ error: "Không thể tải từ điển trợ lý AI." }, { status: 500 });
  }
}
