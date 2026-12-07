import nodemailer from "nodemailer";

const SYSTEM_EMAIL_FROM = process.env.SYSTEM_EMAIL_FROM || "UTT TaskFlow <noreply@taskflow.dev>";

let cachedTransporter: nodemailer.Transporter | null = null;
let testAccountPromise: Promise<nodemailer.TestAccount> | null = null;

async function getTransporter(): Promise<nodemailer.Transporter> {
  if (cachedTransporter) return cachedTransporter;

  if (process.env.SMTP_HOST) {
    console.log("[MailEngine] Initializing Production SMTP Transporter...");
    cachedTransporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: parseInt(process.env.SMTP_PORT || "587"),
      secure: process.env.SMTP_SECURE === "true",
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });
    return cachedTransporter;
  }

  // Create Ethereal Test Account once and cache it
  if (!testAccountPromise) {
    console.log("[MailEngine] Initializing Ethereal Test Account...");
    testAccountPromise = nodemailer.createTestAccount();
  }

  const testAccount = await testAccountPromise;
  cachedTransporter = nodemailer.createTransport({
    host: "smtp.ethereal.email",
    port: 587,
    secure: false,
    auth: {
      user: testAccount.user,
      pass: testAccount.pass,
    },
  });

  return cachedTransporter;
}

export interface SendEmailPayload {
  to: string | string[];
  subject: string;
  html: string;
}

/**
 * Sends an email using cached transporter. Awaits the send operation.
 */
export async function sendEmail({ to, subject, html }: SendEmailPayload): Promise<nodemailer.SentMessageInfo> {
  const targets = Array.isArray(to) ? to.join(", ") : to;
  if (!targets || targets.length === 0) {
    return;
  }

  const transporter = await getTransporter();
  const info = await transporter.sendMail({
    from: SYSTEM_EMAIL_FROM,
    to: targets,
    subject,
    html,
  });

  if (!process.env.SMTP_HOST) {
    const previewUrl = nodemailer.getTestMessageUrl(info);
    console.log(`\n📬 [MOCK-EMAIL] Sent successfully to [${targets}]!\n🔗 Rendered URL: ${previewUrl}\n`);
  }

  return info;
}

/**
 * Fires an email in the background without awaiting its completion.
 * Fully catches and logs errors so it never halts the calling API route.
 */
export function sendEmailBackground(payload: SendEmailPayload): void {
  // Fire and forget, catching errors
  sendEmail(payload).catch((error) => {
    console.error("[MailEngine] Background dispatch failed:", error);
  });
}
