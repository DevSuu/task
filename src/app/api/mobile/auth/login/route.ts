import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { encode } from "next-auth/jwt";
import { prisma } from "@/lib/prisma";
import { AuthError, requireCurrentUser } from "@/lib/auth/session";
import { rateLimit } from "@/lib/security/rate-limit";

const MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

export async function POST(request: Request) {
  const limited = rateLimit(request, "mobile-auth-login", 20);
  if (limited) return limited;

  try {
    const body = await request.json().catch(() => null);
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body?.password === "string" ? body.password : "";

    if (!email || !password) {
      return NextResponse.json(
        { error: "Vui lòng nhập đầy đủ email và mật khẩu." },
        { status: 400 },
      );
    }

    if (!process.env.NEXTAUTH_SECRET) {
      return NextResponse.json(
        { error: "Server authentication secret is not configured." },
        { status: 500 },
      );
    }

    const user = await prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        name: true,
        email: true,
        password: true,
        role: true,
        pvcRole: true,
        equipHubRole: true,
        department: true,
        orgUnitId: true,
        disabled: true,
        orgUnit: { select: { name: true, level: true } },
        managedUnits: { select: { id: true } },
        leaderships: { where: { canApprove: true }, select: { id: true } },
      },
    });

    if (!user || !user.password) {
      return NextResponse.json(
        { error: "Email hoặc mật khẩu không chính xác." },
        { status: 401 },
      );
    }

    if (user.disabled) {
      return NextResponse.json(
        { error: "Tài khoản đã bị vô hiệu hóa." },
        { status: 403 },
      );
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      return NextResponse.json(
        { error: "Email hoặc mật khẩu không chính xác." },
        { status: 401 },
      );
    }

    const tokenPayload = {
      id: user.id,
      sub: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      pvcRole: user.pvcRole,
      orgUnitLevel: user.orgUnit?.level ?? null,
      managesPvcApprovalUnit:
        user.managedUnits.length > 0 || user.leaderships.length > 0 || user.role === "Leader",
    };

    const token = await encode({
      token: tokenPayload,
      secret: process.env.NEXTAUTH_SECRET,
      maxAge: MAX_AGE_SECONDS,
    });

    return NextResponse.json({
      token,
      expiresIn: MAX_AGE_SECONDS,
      user: {
        id: user.id,
        name: user.name || user.email || "User",
        email: user.email || email,
        role: user.role,
        equipHubRole: user.equipHubRole,
        department: user.orgUnit?.name || user.department || "",
        orgUnitId: user.orgUnitId,
      },
    });
  } catch (error) {
    console.error("POST /api/mobile/auth/login error:", error);
    return NextResponse.json({ error: "Không thể đăng nhập lúc này." }, { status: 500 });
  }
}

export async function GET(request: Request) {
  try {
    const user = await requireCurrentUser(request);
    return NextResponse.json({ user });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("GET /api/mobile/auth/login error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
