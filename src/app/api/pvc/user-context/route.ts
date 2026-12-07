import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getPvcUserContext } from "@/lib/pvc/server";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const context = await getPvcUserContext(session.user);
    return NextResponse.json({ context });
  } catch (error) {
    console.error("GET /api/pvc/user-context error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
