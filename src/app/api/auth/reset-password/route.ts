import { NextResponse } from "next/server";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";

export async function POST(request: Request) {
  try {
    const { token, newPassword } = await request.json();

    if (!token || !newPassword) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    // Tokens are stored as SHA-256 hashes; hash the inbound value before lookup.
    const tokenHash = crypto.createHash("sha256").update(String(token)).digest("hex");
    const user = await prisma.user.findUnique({
      where: { resetToken: tokenHash }
    });

    if (!user) {
      return NextResponse.json({ error: "Invalid or expired token." }, { status: 401 });
    }

    // Mathematical Expiry Verification
    if (!user.resetTokenExpiry || user.resetTokenExpiry < new Date()) {
      return NextResponse.json({ error: "Token has expired." }, { status: 401 });
    }

    // Zero-Trust Hashing
    const hashedPassword = await bcrypt.hash(newPassword, 10);

    // Apply strict replacement payload
    await prisma.user.update({
      where: { id: user.id },
      data: {
        password: hashedPassword,
        resetToken: null,
        resetTokenExpiry: null
      }
    });

    return NextResponse.json({ success: true, message: "Password has been reset successfully." });
  } catch (error) {
    console.error("Reset password error:", error);
    return NextResponse.json({ error: "Failed to reset password" }, { status: 500 });
  }
}
