import nodemailer, { Transporter } from "nodemailer";

/**
 * Free email sending through an ordinary Gmail account (SMTP + an app
 * password). No paid provider, no domain needed. Gmail allows roughly 500
 * messages a day; EMAIL_DAILY_LIMIT keeps us safely below that.
 *
 * Env (server only — never in the app):
 *   SMTP_USER          the Gmail address, e.g. speak2split.app@gmail.com
 *   SMTP_PASS          the 16-character Gmail app password
 *   SMTP_HOST          default smtp.gmail.com
 *   SMTP_PORT          default 465 (TLS)
 *   EMAIL_FROM_NAME    default "Speak2Split"
 *   EMAIL_DAILY_LIMIT  default 400
 */

let transporter: Transporter | null = null;
let transporterKey = "";
let sentToday = 0;
let dayKey = "";

export function isMailConfigured(): boolean {
  return !!(process.env.SMTP_USER && process.env.SMTP_PASS);
}

function getTransporter(): Transporter {
  const key = `${process.env.SMTP_HOST}|${process.env.SMTP_PORT}|${process.env.SMTP_USER}`;
  if (!transporter || key !== transporterKey) {
    const port = Number(process.env.SMTP_PORT || 465);
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST || "smtp.gmail.com",
      port,
      secure: port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
    transporterKey = key;
  }
  return transporter;
}

function underDailyLimit(): boolean {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== dayKey) {
    dayKey = today;
    sentToday = 0;
  }
  const limit = Number(process.env.EMAIL_DAILY_LIMIT || 400);
  return sentToday < limit;
}

export class MailLimitError extends Error {}

/** Sends one email. Throws if not configured, over the daily cap, or Gmail rejects it. */
export async function sendMail(to: string, subject: string, html: string, text: string): Promise<{ messageId?: string }> {
  if (!isMailConfigured()) throw new Error("Email is not configured (SMTP_USER / SMTP_PASS)");
  if (!underDailyLimit()) throw new MailLimitError("Daily email limit reached — skipping to protect the Gmail account");
  const fromName = process.env.EMAIL_FROM_NAME || "Speak2Split";
  const info = await getTransporter().sendMail({
    from: `"${fromName.replace(/"/g, "")}" <${process.env.SMTP_USER}>`,
    to,
    subject,
    html,
    text,
  });
  sentToday += 1;
  return { messageId: info.messageId };
}

/** Test helper. */
export function resetMailer() {
  transporter = null;
  transporterKey = "";
  sentToday = 0;
  dayKey = "";
}
