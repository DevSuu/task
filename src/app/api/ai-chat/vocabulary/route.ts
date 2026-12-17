import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { resolveAiConfig } from "@/lib/ai-chat/nine-router-client";
import { getVocabularyForUser } from "@/lib/ai-chat/readonly-queries";

export async function GET(request: Request) {
  try {
    const user = await getCurrentUser(request);
    if (!user) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    const [contextualStrings, cfg] = await Promise.all([
      getVocabularyForUser(user.id),
      Promise.resolve(resolveAiConfig()),
    ]);

    return NextResponse.json({
      contextualStrings,
      llmConfigured: Boolean(cfg.apiKey),
      model: cfg.model,
    });
  } catch (error) {
    console.error("GET /api/ai-chat/vocabulary error:", error);
    return NextResponse.json({ error: "Không thể tải từ điển trợ lý AI." }, { status: 500 });
  }
}
