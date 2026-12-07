import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";
import nodemailer from "nodemailer";
import { SYSTEM_EMAIL_FROM } from "@/lib/emailIdentity";

export async function POST(request: Request) {
  try {
    const { name, email, password, orgUnitId } = await request.json();

    if (
      typeof name !== "string" ||
      typeof email !== "string" ||
      typeof password !== "string" ||
      !name.trim() ||
      !email.trim() ||
      !password
    ) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    if (password.length < 6 || password.length > 128) {
      return NextResponse.json({ error: "Password must be between 6 and 128 characters" }, { status: 400 });
    }

    const cleanName = name.trim().slice(0, 120);
    const cleanEmail = email.trim().toLowerCase();

    const existingUser = await prisma.user.findUnique({
      where: { email: cleanEmail }
    });

    if (existingUser) {
      return NextResponse.json({ error: "Email already in use" }, { status: 409 });
    }

    let validOrgUnitId: string | null = null;
    if (orgUnitId && typeof orgUnitId === "string") {
      const unit = await prisma.orgUnit.findUnique({
        where: { id: orgUnitId },
        select: { id: true, level: true },
      });
      if (!unit || unit.level === 1) {
        return NextResponse.json({ error: "Invalid division/organization unit selected" }, { status: 400 });
      }
      validOrgUnitId = unit.id;
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const newUser = await prisma.user.create({
      data: {
        name: cleanName,
        email: cleanEmail,
        password: hashedPassword,
        orgUnitId: validOrgUnitId,
        role: validOrgUnitId ? "Employee" : "Student"
      }
    });

    // Fire Welcome Email Notification
    try {
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST || "smtp.example.com",
        port: Number(process.env.SMTP_PORT) || 587,
        auth: {
          user: process.env.SMTP_USER || "user",
          pass: process.env.SMTP_PASS || "pass",
        },
      });

      const escapedName = cleanName
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");

      await transporter.sendMail({
        from: SYSTEM_EMAIL_FROM,
        to: cleanEmail,
        subject: "Welcome to TaskFlow! 🎉",
        html: `<h2>Welcome aboard, ${escapedName}!</h2><p>Your enterprise workspace account has been successfully created.</p><p>You can now log in at anytime using this email address.</p>`,
      });
      console.log(`Welcome email successfully queued for ${cleanEmail}`);
    } catch (emailError) {
      console.log("Non-fatal: Email service not fully configured, skipped welcome email dispatch.");
    }

    return NextResponse.json({ success: true, user: { id: newUser.id, email: newUser.email } });
  } catch (error) {
    console.error("Registration error:", error);
    return NextResponse.json({ error: "Failed to register account" }, { status: 500 });
  }
}
