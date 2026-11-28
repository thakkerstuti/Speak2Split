/**
 * Speak2Split — Gmail email relay (Google Apps Script)
 *
 * Why: Render's free plan blocks outgoing SMTP, so the API sends emails over
 * HTTPS to this tiny script, and the script sends them from this Gmail account.
 * Free, no domain needed. Gmail allows about 100 emails a day from a script.
 *
 * Setup (in the Gmail account the app should send from):
 *   1. Go to https://script.google.com → New project. Delete the sample code and paste this file.
 *   2. Replace PASTE_YOUR_SECRET_HERE below with the same long random string you put in
 *      Render as GMAIL_SCRIPT_SECRET. Save.
 *   3. Deploy → New deployment → type "Web app".
 *        Execute as: Me      Who has access: Anyone
 *      Click Deploy, allow the permissions (Advanced → Go to project → Allow).
 *   4. Copy the Web app URL (ends in /exec) into Render as GMAIL_SCRIPT_URL.
 *
 * "Anyone" only means anyone can *reach* the URL — without the secret the script
 * refuses to send anything.
 */
const SECRET = "PASTE_YOUR_SECRET_HERE";

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    if (SECRET === "PASTE_YOUR_SECRET_HERE" || body.secret !== SECRET) {
      return reply({ ok: false, error: "forbidden (secret does not match)" });
    }
    if (!body.to || !body.subject) return reply({ ok: false, error: "missing to/subject" });
    GmailApp.sendEmail(String(body.to), String(body.subject), String(body.text || ""), {
      htmlBody: String(body.html || ""),
      name: String(body.fromName || "Speak2Split"),
    });
    return reply({ ok: true, remainingToday: MailApp.getRemainingDailyQuota() });
  } catch (err) {
    return reply({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

/** Open the web app URL in a browser to check it's deployed: it should say "running". */
function doGet() {
  return reply({ ok: true, status: "Speak2Split email relay is running" });
}
