import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { answerReadOnlyQuestion } from "@/lib/ai-chat/nine-router-client";
import { verifyCsrf } from "@/lib/security/csrf";
import { rateLimit } from "@/lib/security/rate-limit";

const chatBodySchema = z.object({
  message: z.string().trim().min(1, "Vui lòng nhập câu hỏi.").max(1500),
  mode: z.enum(["text", "speech"]).optional().default("text"),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().max(2000),
      })
    )
    .max(10)
    .optional()
    .default([]),
});

export async function POST(request: Request) {
  const authHeader = request.headers.get("authorization") || "";
  if (!authHeader.startsWith("Bearer ")) {
    const csrf = verifyCsrf(request);
    if (csrf) return csrf;
  }

  const limited = rateLimit(request, "ai-chat", 45);
  if (limited) return limited;

  try {
    const user = await getCurrentUser(request);
    if (!user) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = chatBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu câu hỏi không hợp lệ." },
        { status: 400 }
      );
    }

    const reply = await answerReadOnlyQuestion({
      user,
      message: parsed.data.message,
      mode: parsed.data.mode,
      history: parsed.data.history,
    });

    return NextResponse.json(reply);
  } catch (error) {
    console.error("POST /api/ai-chat/chat error:", error);
    return NextResponse.json({ error: "Trợ lý AI tạm thời gặp sự cố khi xử lý." }, { status: 500 });
  }
}
