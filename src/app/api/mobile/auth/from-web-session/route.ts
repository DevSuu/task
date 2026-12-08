import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { encode } from "next-auth/jwt";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { verifyCsrf } from "@/lib/security/csrf";
import { rateLimit } from "@/lib/security/rate-limit";

const MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

/**
 * Exchange an authenticated NextAuth web session cookie for a Bearer JWT
 * used by the PC iOS Simulator Workbench (`/mobile-preview`).
 */
export async function POST(request: Request) {
  const csrfError = verifyCsrf(request);
  if (csrfError) return csrfError;

  const limited = rateLimit(request, "mobile-from-web-session", 30, 60_000);
  if (limited) return limited;

  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "Server auth configuration error" }, { status: 500 });
  }

  const session = await getServerSession(authOptions);
  const email = session?.user?.email?.trim().toLowerCase();
  if (!email) {
    return NextResponse.json(
      { error: "Chưa phát hiện phiên đăng nhập Web trên trình duyệt này." },
      { status: 401 },
    );
  }

  const user = await prisma.user.findUnique({
    where: { email },
    include: {
      orgUnit: { select: { name: true, level: true } },
      managedUnits: { select: { id: true } },
      leaderships: { where: { canApprove: true }, select: { id: true } },
    },
  });

  if (!user) {
    return NextResponse.json({ error: "Không tìm thấy tài khoản người dùng." }, { status: 404 });
  }

  if (user.disabled) {
    return NextResponse.json({ error: "Tài khoản đã bị khóa." }, { status: 403 });
  }

  const managesPvcApprovalUnit =
    user.managedUnits.length > 0 || user.leaderships.length > 0 || user.role === "Leader";

  const token = await encode({
    secret,
    maxAge: MAX_AGE_SECONDS,
    token: {
      sub: user.id,
      id: user.id,
      name: user.name || user.email,
      email: user.email,
      role: user.role,
      pvcRole: user.pvcRole,
      orgUnitLevel: user.orgUnit?.level ?? null,
      managesPvcApprovalUnit,
    },
  });

  return NextResponse.json({
    token,
    expiresIn: MAX_AGE_SECONDS,
    user: {
      id: user.id,
      name: user.name || user.email,
      email: user.email,
      role: user.role,
      equipHubRole: user.equipHubRole,
      department: user.orgUnit?.name || user.department,
      orgUnitId: user.orgUnitId,
    },
  });
}
