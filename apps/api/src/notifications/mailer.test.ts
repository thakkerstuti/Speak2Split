/** Email transports — all network calls mocked; nothing is really sent. */
const mockSmtpSend = jest.fn();
jest.mock("nodemailer", () => ({ __esModule: true, default: { createTransport: () => ({ sendMail: (...a: any[]) => mockSmtpSend(...a) }) } }));

import { describeMailConfig, mailTransport, resetMailer, sendMail } from "./mailer";

const ENV_KEYS = ["GMAIL_SCRIPT_URL", "GMAIL_SCRIPT_SECRET", "BREVO_API_KEY", "EMAIL_FROM_ADDRESS", "SMTP_USER", "SMTP_PASS", "EMAIL_DAILY_LIMIT", "RENDER", "EMAIL_FROM_NAME"];
const SCRIPT_URL = "https://script.google.com/macros/s/abc/exec";
const SECRET = "super-secret-relay-key-123";
const BREVO_KEY = "xkeysib-0123456789abcdef-XYZ";

const jsonResponse = (status: number, body: unknown) =>
  ({ ok: status >= 200 && status < 300, status, json: async () => body, text: async () => JSON.stringify(body) }) as any;

describe("mailer transports", () => {
  const originalFetch = global.fetch;
  beforeEach(() => {
    for (const k of ENV_KEYS) delete process.env[k];
    resetMailer();
    mockSmtpSend.mockReset();
  });
  afterAll(() => {
    global.fetch = originalFetch;
  });

  it("picks the first configured transport: Apps Script, then Brevo, then SMTP", () => {
    expect(mailTransport()).toBe("off");
    process.env.SMTP_USER = "a@gmail.com";
    process.env.SMTP_PASS = "p";
    expect(mailTransport()).toBe("smtp");
    process.env.BREVO_API_KEY = BREVO_KEY;
    process.env.EMAIL_FROM_ADDRESS = "a@gmail.com";
    expect(mailTransport()).toBe("brevo");
    process.env.GMAIL_SCRIPT_URL = SCRIPT_URL;
    process.env.GMAIL_SCRIPT_SECRET = SECRET;
    expect(mailTransport()).toBe("apps-script");
  });

  it("Apps Script: posts the email over HTTPS with the secret", async () => {
    process.env.GMAIL_SCRIPT_URL = SCRIPT_URL;
    process.env.GMAIL_SCRIPT_SECRET = SECRET;
    const fetchMock = jest.fn().mockResolvedValue(jsonResponse(200, { ok: true }));
    global.fetch = fetchMock as any;
    const r = await sendMail("avni@example.com", "Hi", "<p>Hi</p>", "Hi");
    expect(r.transport).toBe("apps-script");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(SCRIPT_URL);
    expect(JSON.parse(init.body)).toMatchObject({ secret: SECRET, to: "avni@example.com", subject: "Hi", html: "<p>Hi</p>", fromName: "Speak2Split" });
  });

  it("Apps Script: a refusal becomes a readable error without the secret", async () => {
    process.env.GMAIL_SCRIPT_URL = SCRIPT_URL;
    process.env.GMAIL_SCRIPT_SECRET = SECRET;
    global.fetch = jest.fn().mockResolvedValue(jsonResponse(200, { ok: false, error: `forbidden ${SECRET}` })) as any;
    const err = await sendMail("a@b.co", "s", "h", "t").catch((e) => e);
    expect(err.message).toMatch(/Gmail script refused the email: forbidden/);
    expect(err.message).not.toContain(SECRET);
  });

  it("Apps Script: explains an HTML (not deployed for 'Anyone') response", async () => {
    process.env.GMAIL_SCRIPT_URL = SCRIPT_URL;
    process.env.GMAIL_SCRIPT_SECRET = SECRET;
    global.fetch = jest.fn().mockResolvedValue({ ok: true, status: 200, text: async () => "<html>Sign in</html>" }) as any;
    await expect(sendMail("a@b.co", "s", "h", "t")).rejects.toThrow(/deployed as a web app with access 'Anyone'/);
  });

  it("Brevo: calls the transactional API with the key header and verified sender", async () => {
    process.env.BREVO_API_KEY = BREVO_KEY;
    process.env.EMAIL_FROM_ADDRESS = "speak2split.app@gmail.com";
    const fetchMock = jest.fn().mockResolvedValue(jsonResponse(201, { messageId: "<m1>" }));
    global.fetch = fetchMock as any;
    const r = await sendMail("avni@example.com", "Hi", "<p>Hi</p>", "Hi");
    expect(r).toMatchObject({ transport: "brevo", messageId: "<m1>" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.brevo.com/v3/smtp/email");
    expect(init.headers["api-key"]).toBe(BREVO_KEY);
    expect(JSON.parse(init.body)).toMatchObject({ sender: { email: "speak2split.app@gmail.com" }, to: [{ email: "avni@example.com" }] });
  });

  it("Brevo: errors never contain the API key", async () => {
    process.env.BREVO_API_KEY = BREVO_KEY;
    process.env.EMAIL_FROM_ADDRESS = "a@gmail.com";
    global.fetch = jest.fn().mockResolvedValue(jsonResponse(401, { message: `Key not found: ${BREVO_KEY}` })) as any;
    const err = await sendMail("a@b.co", "s", "h", "t").catch((e) => e);
    expect(err.message).toMatch(/Brevo rejected the email \(HTTP 401\)/);
    expect(err.message).not.toContain(BREVO_KEY);
  });

  it("SMTP: a blocked connection says Render blocks SMTP and what to use instead", async () => {
    process.env.SMTP_USER = "a@gmail.com";
    process.env.SMTP_PASS = "app-pass-1234";
    mockSmtpSend.mockRejectedValue(new Error("connect ETIMEDOUT 142.250.4.108:465"));
    await expect(sendMail("a@b.co", "s", "h", "t")).rejects.toThrow(/Render's free plan blocks it; use GMAIL_SCRIPT_URL or BREVO_API_KEY/);
  });

  it("stops at the daily limit to protect the sending account", async () => {
    process.env.GMAIL_SCRIPT_URL = SCRIPT_URL;
    process.env.GMAIL_SCRIPT_SECRET = SECRET;
    process.env.EMAIL_DAILY_LIMIT = "2";
    global.fetch = jest.fn().mockResolvedValue(jsonResponse(200, { ok: true })) as any;
    await sendMail("a@b.co", "s", "h", "t");
    await sendMail("a@b.co", "s", "h", "t");
    await expect(sendMail("a@b.co", "s", "h", "t")).rejects.toThrow(/Daily email limit/);
  });

  it("startup line names the transport and warns about SMTP on Render", () => {
    expect(describeMailConfig()).toMatch(/off/);
    process.env.SMTP_USER = "a@gmail.com";
    process.env.SMTP_PASS = "p";
    process.env.RENDER = "true";
    expect(describeMailConfig()).toMatch(/transport: smtp — WARNING: Render's free plan blocks SMTP/);
    process.env.GMAIL_SCRIPT_URL = SCRIPT_URL;
    process.env.GMAIL_SCRIPT_SECRET = SECRET;
    expect(describeMailConfig()).toBe("[email] transport: apps-script");
  });
});
