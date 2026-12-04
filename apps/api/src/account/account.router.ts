import { Router, Request, Response } from "express";
import { z } from "zod";
import { AuthedRequest, requireAuth } from "../auth/auth.router";
import { deleteAccount, planAccountDeletion } from "./delete-account";

/** Signed-in account management: see what deletion will do, then delete. */
export const accountRouter = Router();
accountRouter.use(requireAuth);

accountRouter.get("/deletion-summary", async (req: AuthedRequest, res: Response) => {
  return res.json(await planAccountDeletion(req.userId!));
});

const confirmSchema = z.object({ confirm: z.literal("DELETE") });

accountRouter.delete("/", async (req: AuthedRequest, res: Response) => {
  if (!confirmSchema.safeParse(req.body).success) {
    return res.status(400).json({ error: 'Type DELETE to confirm you want to delete your account.' });
  }
  try {
    const result = await deleteAccount(req.userId!);
    return res.json({ deleted: true, ...result });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error("Account deletion failed:", (err as Error).message);
    return res.status(500).json({ error: "We couldn't delete your account right now. Please try again." });
  }
});

/**
 * Public page (no sign-in) for Google Play's "delete account" link: explains
 * how to delete in the app and how to ask for deletion without it.
 */
export const deleteAccountPage = Router();
deleteAccountPage.get("/", (_req: Request, res: Response) => {
  const support = (process.env.SUPPORT_EMAIL ?? "").replace(/[<>"&]/g, "");
  const contact = support
    ? `<p>Can't open the app? Email <a href="mailto:${support}?subject=Delete%20my%20Speak2Split%20account">${support}</a> from the address you signed up with and we'll delete your account within 30 days.</p>`
    : `<p>Can't open the app? Reply to any email you've received from Speak2Split and ask for your account to be deleted.</p>`;
  res.type("html").send(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Delete your Speak2Split account</title>
<style>body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:640px;margin:40px auto;padding:0 20px;color:#0F172A;line-height:1.6}h1{font-size:24px}h2{font-size:17px;margin-top:28px}li{margin:4px 0}a{color:#2563EB}</style></head>
<body>
<h1>Delete your Speak2Split account</h1>
<h2>In the app</h2>
<ol><li>Open Speak2Split and go to <b>Profile</b>.</li><li>Tap <b>Delete account</b> at the bottom.</li><li>Review what will be deleted, type <b>DELETE</b> and confirm.</li></ol>
<h2>Without the app</h2>
${contact}
<h2>What is deleted</h2>
<ul><li>Your name, email, phone number, password and Google sign-in link.</li><li>Your saved people, notifications, settings, templates and uploaded documents.</li><li>Groups where you were the only member, with everything in them.</li></ul>
<h2>What is kept</h2>
<p>In groups shared with other people, expense and payment amounts stay so their balances remain correct. They show as "Deleted user" and contain none of your personal details.</p>
</body></html>`);
});
