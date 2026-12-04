import { ContactModel } from "../db/models/Contact";
import { GroupModel } from "../db/models/Group";
import { UserModel } from "../db/models/User";
import { isMailConfigured, sendMail } from "./mailer";
import type { GroupRecap } from "../recap/recap";

/**
 * Emails for people who were added from someone's People list but don't have
 * a Speak2Split account (guest members). Their email lives on the contact the
 * adder saved — it is never copied onto the guest profile, so it can't be
 * used to log in or to match anyone else.
 *
 * Every function here is fire-and-forget: it never throws, so a mail problem
 * can never break adding a member or saving an expense.
 */

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

export const formatRupees = (n: number) =>
  "₹" + Number(n).toLocaleString("en-IN", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 });

const firstName = (name?: string | null) => (name ?? "").trim().split(/\s+/)[0] || "Someone";

/** The email saved for a guest by the person who added them, if any. */
async function guestEmail(guestId: unknown): Promise<string | null> {
  const contact = await ContactModel.findOne({ targetUserId: guestId, email: { $exists: true } }).lean();
  const email = (contact as any)?.email?.trim();
  return email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

function layout(heading: string, lines: string[], actorName: string) {
  const body = lines.map((l) => `<p style="margin:0 0 12px;font-size:15px;line-height:22px;color:#334155">${l}</p>`).join("");
  const html = `<!doctype html><html><body style="margin:0;background:#F8FAFD;font-family:Arial,Helvetica,sans-serif">
<div style="max-width:480px;margin:0 auto;padding:24px">
  <div style="background:#2563EB;color:#fff;border-radius:16px 16px 0 0;padding:18px 22px;font-size:18px;font-weight:bold">Speak2Split</div>
  <div style="background:#fff;border:1px solid #E2E8F0;border-top:0;border-radius:0 0 16px 16px;padding:22px">
    <h2 style="margin:0 0 14px;font-size:20px;color:#0F172A">${heading}</h2>
    ${body}
  </div>
  <p style="font-size:12px;line-height:18px;color:#94A3B8;margin:14px 4px 0">
    You got this email because ${escapeHtml(actorName)} added you on Speak2Split, an app for splitting shared expenses.
    If you don't know them, you can ignore it — reply to this email and we'll stop.
  </p>
</div></body></html>`;
  return html;
}

async function safeSend(to: string, subject: string, html: string, text: string) {
  try {
    await sendMail(to, subject, html, text);
  } catch (err) {
    console.warn(`[email] not sent to a guest: ${(err as Error).message}`);
  }
}

/** "Stuti added you to Goa". */
export async function emailGuestAddedToGroup(guestId: string, groupId: string, actorId: string): Promise<void> {
  try {
    if (!isMailConfigured()) return;
    const [guest, actor, group, to] = await Promise.all([
      UserModel.findById(guestId).lean(),
      UserModel.findById(actorId).lean(),
      GroupModel.findById(groupId).lean(),
      guestEmail(guestId),
    ]);
    if (!to || !(guest as any)?.isGuest || !group) return;
    const actorName = (actor as any)?.displayName ?? "A friend";
    const groupName = (group as any).name ?? "a group";
    const subject = `${firstName(actorName)} added you to "${groupName}" on Speak2Split`;
    const html = layout(
      `You've been added to ${escapeHtml(groupName)}`,
      [
        `Hi ${escapeHtml(firstName((guest as any).displayName))},`,
        `<b>${escapeHtml(actorName)}</b> added you to the group <b>${escapeHtml(groupName)}</b> to keep track of shared expenses.`,
        `When an expense includes you, we'll email you your share so you always know where you stand.`,
      ],
      actorName
    );
    const text = `Hi ${firstName((guest as any).displayName)}, ${actorName} added you to the group "${groupName}" on Speak2Split to keep track of shared expenses. When an expense includes you, we'll email you your share.`;
    await safeSend(to, subject, html, text);
  } catch (err) {
    console.warn(`[email] group-added email failed: ${(err as Error).message}`);
  }
}

interface ExpenseLike {
  _id: unknown;
  groupId: unknown;
  title: string;
  amount: number;
  createdById: unknown;
  payers: { userId: unknown; amountPaid: number }[];
  participants: { userId: unknown; shareAmount: number }[];
}

/** "Stuti added Dinner ₹1,200 in Goa — your share is ₹600". */
export async function emailGuestsAboutExpense(expense: ExpenseLike): Promise<void> {
  try {
    if (!isMailConfigured()) return;
    const actorId = String(expense.createdById);
    const others = expense.participants.filter((p) => String(p.userId) !== actorId && Number(p.shareAmount) > 0);
    if (others.length === 0) return;

    const ids = [...new Set([actorId, ...expense.payers.map((p) => String(p.userId)), ...others.map((p) => String(p.userId))])];
    const [users, group] = await Promise.all([UserModel.find({ _id: { $in: ids } }).lean(), GroupModel.findById(expense.groupId).lean()]);
    const byId = new Map((users as any[]).map((u) => [String(u._id), u]));
    const actorName = byId.get(actorId)?.displayName ?? "A friend";
    const groupName = (group as any)?.name ?? "your group";
    const payerText =
      expense.payers.length === 1
        ? `${String(expense.payers[0].userId) === actorId ? actorName : byId.get(String(expense.payers[0].userId))?.displayName ?? "Someone"} paid`
        : `${expense.payers.length} people paid`;

    for (const p of others) {
      const guest = byId.get(String(p.userId));
      if (!guest?.isGuest) continue; // registered users get in-app notifications instead
      const to = await guestEmail(p.userId);
      if (!to) continue;
      const share = formatRupees(p.shareAmount);
      const paidMine = expense.payers.find((x) => String(x.userId) === String(p.userId))?.amountPaid ?? 0;
      const owes = Number(p.shareAmount) - Number(paidMine);
      const subject = `${expense.title} — your share is ${share} (${groupName})`;
      const owesLine =
        owes > 0.009
          ? `You owe <b>${escapeHtml(formatRupees(owes))}</b> for this.`
          : owes < -0.009
            ? `You paid more than your share, so others owe you <b>${escapeHtml(formatRupees(-owes))}</b>.`
            : `You're even on this one.`;
      const html = layout(
        `${escapeHtml(expense.title)} · ${escapeHtml(formatRupees(expense.amount))}`,
        [
          `Hi ${escapeHtml(firstName(guest.displayName))},`,
          `<b>${escapeHtml(actorName)}</b> added an expense in <b>${escapeHtml(groupName)}</b>. ${escapeHtml(payerText)} ${escapeHtml(formatRupees(expense.amount))}.`,
          `Your share: <b>${escapeHtml(share)}</b>. ${owesLine}`,
        ],
        actorName
      );
      const text = `Hi ${firstName(guest.displayName)}, ${actorName} added "${expense.title}" (${formatRupees(expense.amount)}) in ${groupName}. Your share: ${share}.`;
      await safeSend(to, subject, html, text);
    }
  } catch (err) {
    console.warn(`[email] expense email failed: ${(err as Error).message}`);
  }
}

/** "Looking back at Goa" for a guest (no app): the group's recap by email. */
export async function emailGuestTripRecap(guestId: string, recap: GroupRecap, creatorId: string): Promise<void> {
  try {
    if (!isMailConfigured()) return;
    const [guest, creator, to] = await Promise.all([UserModel.findById(guestId).lean(), UserModel.findById(creatorId).lean(), guestEmail(guestId)]);
    if (!to || !(guest as any)?.isGuest) return;
    const actorName = (creator as any)?.displayName ?? "A friend";
    const name = recap.group.name;
    const awards = recap.awards
      .slice(0, 5)
      .map((a) => `<b>${escapeHtml(a.title)}</b>: ${escapeHtml(a.displayName)} — ${escapeHtml(a.detail)}`);
    const html = layout(
      `Looking back at ${escapeHtml(name)}`,
      [
        `Hi ${escapeHtml(firstName((guest as any).displayName))},`,
        `Here's your group recap: <b>${escapeHtml(formatRupees(recap.totalSpent))}</b> across ${recap.expenseCount} expenses with ${recap.memberCount} people.`,
        ...awards,
      ],
      actorName
    );
    const text = `Looking back at ${name}: ${formatRupees(recap.totalSpent)} across ${recap.expenseCount} expenses. ` +
      recap.awards.slice(0, 5).map((a) => `${a.title}: ${a.displayName} (${a.detail})`).join("; ");
    await safeSend(to, `Your ${name} recap`, html, text);
  } catch (err) {
    console.warn(`[email] recap email failed: ${(err as Error).message}`);
  }
}
