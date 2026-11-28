import nodemailer, { Transporter } from "nodemailer";

/**
 * Free email sending. Render's free plan blocks outgoing SMTP (ports 25/465/587),
 * so the default transports go over HTTPS instead. The first one configured wins:
 *
 * 1. "apps-script" — a tiny Google Apps Script web app inside the app's own Gmail
 *    account sends the mail (GmailApp). Free, no domain, ~100 emails/day.
 *      GMAIL_SCRIPT_URL     the web app URL (https://script.google.com/macros/s/…/exec)
 *      GMAIL_SCRIPT_SECRET  a long random string, also pasted into the script
 * 2. "brevo" — Brevo's free transactional API (300 emails/day).
 *      BREVO_API_KEY, EMAIL_FROM_ADDRESS (a sender verified in Brevo)
 * 3. "smtp" — plain SMTP (e.g. Gmail + app password). Works locally or on a paid
 *    host, NOT on Render's free plan.
 *      SMTP_USER, SMTP_PASS, optional SMTP_HOST (smtp.gmail.com), SMTP_PORT (465)
 *
 * Shared: EMAIL_FROM_NAME (default "Speak2Split"), EMAIL_DAILY_LIMIT (default
 * 90 for apps-script, 280 for brevo, 400 for smtp — under each provider's cap).
 * All secrets are server-only and never logged.
 */

export type MailTransport = "apps-script" | "brevo" | "smtp" | "off";

export function mailTransport(): MailTransport {
  if (process.env.GMAIL_SCRIPT_URL && process.env.GMAIL_SCRIPT_SECRET) return "apps-script";
  if (process.env.BREVO_API_KEY && process.env.EMAIL_FROM_ADDRESS) return "brevo";
  if (process.env.SMTP_USER && process.env.SMTP_PASS) return "smtp";
  return "off";
}

export function isMailConfigured(): boolean {
  return mailTransport() !== "off";
}

const DEFAULT_LIMIT: Record<MailTransport, number> = { "apps-script": 90, brevo: 280, smtp: 400, off: 0 };
const TIMEOUT_MS = 20_000;

let transporter: Transporter | null = null;
let transporterKey = "";
let sentToday = 0;
let dayKey = "";

export class MailLimitError extends Error {}

function underDailyLimit(t: MailTransport): boolean {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== dayKey) {
    dayKey = today;
    sentToday = 0;
  }
  const limit = Number(process.env.EMAIL_DAILY_LIMIT || DEFAULT_LIMIT[t]);
  return sentToday < limit;
}

/** Removes every configured secret from a message before it is logged or returned. */
export function redactMailSecrets(text: string): string {
  let out = text;
  for (const k of ["GMAIL_SCRIPT_SECRET", "BREVO_API_KEY", "SMTP_PASS"]) {
    const v = process.env[k];
    if (v && v.length >= 4) out = out.split(v).join("***");
  }
  return out.replace(/xkeysib-[A-Za-z0-9-]+/g, "***");
}

async function postJson(url: string, body: unknown, headers: Record<string, string> = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json", ...headers },
      body: JSON.stringify(body),
      signal: ctrl.signal,
      redirect: "follow",
    });
  } catch (err) {
    if ((err as Error).name === "AbortError") throw new Error(`Email request timed out after ${TIMEOUT_MS / 1000}s`);
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function viaAppsScript(to: string, subject: string, html: string, text: string, fromName: string) {
  const res = await postJson(process.env.GMAIL_SCRIPT_URL!, {
    secret: process.env.GMAIL_SCRIPT_SECRET,
    to,
    subject,
    html,
    text,
    fromName,
  });
  const raw = await res.text();
  let json: { ok?: boolean; error?: string } = {};
  try {
    json = JSON.parse(raw);
  } catch {
    /* Google returns an HTML page when the script isn't deployed for "Anyone" */
  }
  if (!res.ok || !json.ok) {
    const why = json.error ?? (raw.includes("<html") ? "the script URL didn't return JSON — check it is deployed as a web app with access 'Anyone'" : `HTTP ${res.status}`);
    throw new Error(`Gmail script refused the email: ${why}`);
  }
  return { messageId: undefined };
}

async function viaBrevo(to: string, subject: string, html: string, text: string, fromName: string) {
  const res = await postJson(
    "https://api.brevo.com/v3/smtp/email",
    {
      sender: { name: fromName, email: process.env.EMAIL_FROM_ADDRESS },
      to: [{ email: to }],
      subject,
      htmlContent: html,
      textContent: text,
    },
    { "api-key": process.env.BREVO_API_KEY! }
  );
  const json = (await res.json().catch(() => ({}))) as { messageId?: string; message?: string; code?: string };
  if (!res.ok) throw new Error(`Brevo rejected the email (HTTP ${res.status}): ${json.message ?? json.code ?? "unknown error"}`);
  return { messageId: json.messageId };
}

function smtpTransporter(): Transporter {
  const key = `${process.env.SMTP_HOST}|${process.env.SMTP_PORT}|${process.env.SMTP_USER}`;
  if (!transporter || key !== transporterKey) {
    const port = Number(process.env.SMTP_PORT || 465);
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST || "smtp.gmail.com",
      port,
      secure: port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      connectionTimeout: TIMEOUT_MS,
    });
    transporterKey = key;
  }
  return transporter;
}

async function viaSmtp(to: string, subject: string, html: string, text: string, fromName: string) {
  const info = await smtpTransporter().sendMail({
    from: `"${fromName.replace(/"/g, "")}" <${process.env.SMTP_USER}>`,
    to,
    subject,
    html,
    text,
  });
  return { messageId: info.messageId };
}

/** Sends one email with the configured transport. Throws a redacted, readable error on failure. */
export async function sendMail(to: string, subject: string, html: string, text: string): Promise<{ messageId?: string; transport: MailTransport }> {
  const t = mailTransport();
  if (t === "off") throw new Error("Email is not configured (set GMAIL_SCRIPT_URL + GMAIL_SCRIPT_SECRET, or BREVO_API_KEY, or SMTP_USER + SMTP_PASS)");
  if (!underDailyLimit(t)) throw new MailLimitError("Daily email limit reached — skipping to protect the sending account");
  const fromName = (process.env.EMAIL_FROM_NAME || "Speak2Split").replace(/[\r\n"]/g, "");
  try {
    const r =
      t === "apps-script"
        ? await viaAppsScript(to, subject, html, text, fromName)
        : t === "brevo"
          ? await viaBrevo(to, subject, html, text, fromName)
          : await viaSmtp(to, subject, html, text, fromName);
    sentToday += 1;
    return { ...r, transport: t };
  } catch (err) {
    const msg = redactMailSecrets((err as Error).message ?? String(err));
    const hint =
      t === "smtp" && /ETIMEDOUT|ENETUNREACH|ECONNREFUSED|timed out|Greeting never received/i.test(msg)
        ? " (outgoing SMTP looks blocked — Render's free plan blocks it; use GMAIL_SCRIPT_URL or BREVO_API_KEY instead)"
        : "";
    throw new Error(msg + hint);
  }
}

/** One line for the startup log — never includes secrets. */
export function describeMailConfig(): string {
  const t = mailTransport();
  if (t === "off") return "[email] off — no email transport configured";
  const warn = t === "smtp" && process.env.RENDER ? " — WARNING: Render's free plan blocks SMTP; switch to GMAIL_SCRIPT_URL or BREVO_API_KEY" : "";
  return `[email] transport: ${t}${warn}`;
}

/** Test helper. */
export function resetMailer() {
  transporter = null;
  transporterKey = "";
  sentToday = 0;
  dayKey = "";
}
