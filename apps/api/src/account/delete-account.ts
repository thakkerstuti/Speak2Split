import { UserModel } from "../db/models/User";
import { GroupModel, GroupMemberModel } from "../db/models/Group";
import { ExpenseModel } from "../db/models/Expense";
import { SettlementModel } from "../db/models/Settlement";
import { ContactModel } from "../db/models/Contact";
import { ActivityEventModel } from "../db/models/ActivityEvent";
import { DocumentModel } from "../db/models/Document";
import { ExpenseTemplateModel } from "../db/models/ExpenseTemplate";
import { RecurringExpenseModel } from "../db/models/RecurringExpense";
import { ShoppingListModel } from "../db/models/ShoppingList";
import { NotificationModel, NotificationPreferenceModel, NotificationDeviceModel } from "../db/models/Notification";
import { deleteFile } from "../documents/storage";
import { computeGroupBalances } from "../settlements/settlements.router";
import { isMailConfigured, sendMail } from "../notifications/mailer";

/**
 * Account and data deletion (DPDP Act, Google Play account-deletion policy).
 *
 * - Erased: name, email, phone, password, Google/Apple links, the user's People
 *   list, notifications, devices, settings, templates and uploaded documents.
 * - Groups with no other registered member are deleted entirely (with any
 *   guests only this user added).
 * - Shared groups keep the expense and payment amounts so other members'
 *   balances stay correct, but the user is anonymised as "Deleted user".
 *   Retaining that minimum is allowed where it's needed for other people's
 *   records; nothing in it identifies the person any more.
 */

export interface DeletionPlan {
  soloGroups: { id: string; name: string }[];
  sharedGroups: { id: string; name: string; yourBalance: number }[];
  youOwe: number;
  youAreOwed: number;
}

/** Best effort: a missing or already-removed file must not block erasing the account. */
async function removeFile(key: string) {
  try {
    await deleteFile(key);
  } catch {
    /* already gone */
  }
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** What deleting this account would do — shown to the user before they confirm. */
export async function planAccountDeletion(userId: string): Promise<DeletionPlan> {
  const memberships: any[] = await GroupMemberModel.find({ userId, status: "ACTIVE" }).lean();
  const soloGroups: DeletionPlan["soloGroups"] = [];
  const sharedGroups: DeletionPlan["sharedGroups"] = [];
  let youOwe = 0;
  let youAreOwed = 0;
  for (const m of memberships) {
    const group: any = await GroupModel.findById(m.groupId).lean();
    if (!group) continue;
    if (await hasOtherRegisteredMember(String(group._id), userId)) {
      const { balances, settlements } = await computeGroupBalances(String(group._id));
      for (const s of settlements) {
        if (s.fromUserId === userId) youOwe += s.amount;
        if (s.toUserId === userId) youAreOwed += s.amount;
      }
      sharedGroups.push({ id: String(group._id), name: group.name, yourBalance: round2(balances.find((b) => b.userId === userId)?.netBalance ?? 0) });
    } else {
      soloGroups.push({ id: String(group._id), name: group.name });
    }
  }
  return { soloGroups, sharedGroups, youOwe: round2(youOwe), youAreOwed: round2(youAreOwed) };
}

async function hasOtherRegisteredMember(groupId: string, userId: string): Promise<boolean> {
  const others: any[] = await GroupMemberModel.find({ groupId, status: "ACTIVE" }).lean();
  const otherIds = others.map((o) => String(o.userId)).filter((id) => id !== userId);
  if (!otherIds.length) return false;
  const users: any[] = await UserModel.find({ _id: { $in: otherIds } }).lean();
  return users.some((u) => !u.isGuest && u.isActive !== false);
}

/** Deletes a whole group and everything in it, including stored files. */
async function purgeGroup(groupId: string) {
  const docs: any[] = await DocumentModel.find({ groupId }).lean();
  for (const d of docs) await removeFile(d.filePath);
  await Promise.all([
    ExpenseModel.deleteMany({ groupId }),
    SettlementModel.deleteMany({ groupId }),
    ActivityEventModel.deleteMany({ groupId }),
    DocumentModel.deleteMany({ groupId }),
    ShoppingListModel.deleteMany({ groupId }),
    ExpenseTemplateModel.deleteMany({ groupId }),
    RecurringExpenseModel.deleteMany({ groupId }),
    NotificationModel.deleteMany({ groupId }),
  ]);
  await GroupMemberModel.deleteMany({ groupId });
  await GroupModel.deleteMany({ _id: groupId });
}

export async function deleteAccount(userId: string): Promise<{ groupsDeleted: number; groupsAnonymised: number }> {
  const user: any = await UserModel.findById(userId).lean();
  if (!user || user.isActive === false) throw new Error("Account not found");

  // 1. Groups: delete solo groups outright; keep shared ones (anonymised below).
  const memberships: any[] = await GroupMemberModel.find({ userId }).lean();
  const groupIds = [...new Set(memberships.map((m) => String(m.groupId)))];
  const guestCandidates = new Set<string>();
  let groupsDeleted = 0;
  const sharedGroupIds: string[] = [];
  for (const gid of groupIds) {
    if (await hasOtherRegisteredMember(gid, userId)) {
      sharedGroupIds.push(gid);
      continue;
    }
    const members: any[] = await GroupMemberModel.find({ groupId: gid }).lean();
    members.forEach((m) => String(m.userId) !== userId && guestCandidates.add(String(m.userId)));
    await purgeGroup(gid);
    groupsDeleted++;
  }

  // 2. Shared groups: stop recurring charges that involve the user; remove their uploads.
  if (sharedGroupIds.length) {
    const recurring: any[] = await RecurringExpenseModel.find({ groupId: { $in: sharedGroupIds }, isActive: true }).lean();
    for (const r of recurring) {
      const involved =
        String(r.createdById) === userId ||
        (r.payers ?? []).some((p: any) => String(p.userId) === userId) ||
        (r.participants ?? []).some((p: any) => String(p.userId) === userId);
      if (involved) await RecurringExpenseModel.updateOne({ _id: r._id }, { $set: { isActive: false } });
    }
    const docs: any[] = await DocumentModel.find({ uploadedById: userId }).lean();
    for (const d of docs) await removeFile(d.filePath);
    await DocumentModel.deleteMany({ uploadedById: userId });
  }

  // 3. The user's own data everywhere.
  const owned: any[] = await ContactModel.find({ ownerUserId: userId }).lean();
  owned.forEach((c) => c.targetUserId && guestCandidates.add(String(c.targetUserId)));
  await Promise.all([
    ContactModel.deleteMany({ ownerUserId: userId }),
    ExpenseTemplateModel.deleteMany({ ownerId: userId }),
    NotificationModel.deleteMany({ userId }),
    NotificationPreferenceModel.deleteMany({ userId }),
    NotificationDeviceModel.deleteMany({ userId }),
  ]);
  // Other people's address books keep their own entry, but it no longer points at this account.
  await ContactModel.updateMany({ targetUserId: userId }, { $set: { targetUserId: null } });

  // 4. Guests only this user added, now in no group at all.
  for (const gid of guestCandidates) {
    const guest: any = await UserModel.findById(gid).lean();
    if (!guest?.isGuest) continue;
    const stillMember = await GroupMemberModel.exists({ userId: gid });
    const stillLinked = await ContactModel.exists({ targetUserId: gid });
    if (!stillMember && !stillLinked) await UserModel.deleteMany({ _id: gid });
  }

  // 5. Confirmation email (sent before the address is erased).
  const realEmail = typeof user.email === "string" && !/\.internal$/i.test(user.email) ? user.email : null;
  if (realEmail && isMailConfigured()) {
    await sendMail(
      realEmail,
      "Your Speak2Split account has been deleted",
      `<p style="font-family:Arial,sans-serif;font-size:15px;line-height:22px">Hi ${String(user.displayName ?? "").replace(/[<>&"]/g, "")},</p>
<p style="font-family:Arial,sans-serif;font-size:15px;line-height:22px">Your Speak2Split account and personal data have been deleted. In groups you shared with others, the expense amounts remain so their balances stay correct, but they no longer show your name or contact details.</p>
<p style="font-family:Arial,sans-serif;font-size:13px;color:#64748B">If you didn't ask for this, reply to this email.</p>`,
      "Your Speak2Split account and personal data have been deleted. In shared groups the expense amounts remain so other members' balances stay correct, but they no longer show your name or contact details."
    ).catch(() => undefined);
  }

  // 6. Anonymise the account itself. It can no longer sign in, and the email/Google
  //    identity is free to be used for a brand-new account.
  await UserModel.updateOne(
    { _id: userId },
    {
      $set: {
        email: `deleted-${userId}@deleted.speak2split.internal`,
        displayName: "Deleted user",
        firstName: "Deleted",
        lastName: null,
        phone: null,
        normalizedPhone: null,
        avatarUrl: null,
        passwordHash: null,
        authAccounts: [],
        isActive: false,
        deletedAt: new Date(),
      },
    }
  );

  return { groupsDeleted, groupsAnonymised: sharedGroupIds.length };
}
