import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import crypto from "crypto";
import nodemailer from "nodemailer";
import { SYSTEM_EMAIL_FROM } from "@/lib/emailIdentity";

const RESET_RESPONSE = {
  success: true,
  message: "If the account exists, a reset email has been sent.",
};

export async function POST(request: Request) {
  try {
    const { email } = await request.json();

    if (!email) {
      return NextResponse.json({ error: "Email is required" }, { status: 400 });
    }

    const cleanEmail = email.trim().toLowerCase();

    const user = await prisma.user.findUnique({
      where: { email: cleanEmail }
    });

    if (!user) {
      return NextResponse.json(RESET_RESPONSE);
    }

    // Generate a high-entropy token shown to the user, store only its SHA-256 hash so a DB read can't be
    // turned into an account takeover. The plaintext token is what we email.
    const token = crypto.randomBytes(32).toString("hex");
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    const expiry = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

    await prisma.user.update({
      where: { id: user.id },
      data: {
        resetToken: tokenHash,
        resetTokenExpiry: expiry
      }
    });

    try {
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST || "smtp.example.com",
        port: Number(process.env.SMTP_PORT) || 587,
        auth: {
          user: process.env.SMTP_USER || "user",
          pass: process.env.SMTP_PASS || "pass",
        },
      });

      const resetLink = `${process.env.NEXTAUTH_URL || 'http://localhost:3004'}/reset-password?token=${token}`;

      await transporter.sendMail({
        from: SYSTEM_EMAIL_FROM,
        to: cleanEmail,
        subject: "Security Alert: Password Reset Request",
        html: `<h2>Password Reset Protocol</h2>
               <p>Your workspace account has requested a password reset.</p>
               <p>Click the link below to securely create a new password. This link expires in 1 hour.</p>
               <br/>
               <a href="${resetLink}" style="padding:10px 20px;background:#f97316;color:white;text-decoration:none;border-radius:5px;">Reset Password</a>
               <br/><br/>
               <p>If you did not request this, please ignore this email.</p>`,
      });
      console.log(`Password reset email queued for ${cleanEmail}`);
    } catch {
      console.log("Non-fatal: Email service not fully configured. Password reset email skipped.");
    }

    return NextResponse.json(RESET_RESPONSE);
  } catch (error) {
    console.error("Forgot password error:", error);
    return NextResponse.json({ error: "Failed to process request" }, { status: 500 });
  }
}
