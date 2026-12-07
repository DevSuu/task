import nodemailer from "nodemailer";
import twilio from "twilio";

export type AlertPayload = {
  toEmail?: string;
  toPhone?: string;
  subject: string;
  message: string;
};

export async function sendOperationalAlert(payload: AlertPayload) {
  const results: Array<{ channel: "email" | "sms"; ok: boolean; detail: string }> = [];

  if (payload.toEmail) {
    results.push(await sendEmail(payload));
  }

  if (payload.toPhone) {
    results.push(await sendSms(payload));
  }

  return results;
}

async function sendEmail(payload: AlertPayload) {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  if (!host || !user || !pass) {
    return { channel: "email" as const, ok: false, detail: "SMTP is not configured" };
  }

  const transporter = nodemailer.createTransport({
    host,
    port: Number(process.env.SMTP_PORT ?? 587),
    secure: process.env.SMTP_SECURE === "true",
    auth: { user, pass },
  });

  await transporter.sendMail({
    to: payload.toEmail,
    from: process.env.SMTP_FROM ?? user,
    subject: payload.subject,
    text: payload.message,
  });

  return { channel: "email" as const, ok: true, detail: "sent" };
}

async function sendSms(payload: AlertPayload) {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_FROM_NUMBER;

  if (!sid || !token || !from || !payload.toPhone) {
    return { channel: "sms" as const, ok: false, detail: "Twilio is not configured" };
  }

  const client = twilio(sid, token);
  await client.messages.create({
    to: payload.toPhone,
    from,
    body: `${payload.subject}: ${payload.message}`,
  });

  return { channel: "sms" as const, ok: true, detail: "sent" };
}
