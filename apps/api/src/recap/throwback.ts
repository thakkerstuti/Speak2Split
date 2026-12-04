import cron from "node-cron";
import { ExpenseModel } from "../db/models/Expense";
import { GroupModel, GroupMemberModel } from "../db/models/Group";
import { UserModel } from "../db/models/User";
import { notify } from "../notifications/notification.service";
import { emailGuestTripRecap } from "../notifications/guest-email";
import { buildGroupRecap } from "./recap";

/**
 * "Remember Goa? 🌴" — once a group has gone quiet for 2–3 months, send its
 * members a one-time nudge to look at the recap. Each group is nudged at most
 * once (Group.recapNotifiedAt), so nobody gets spammed.
 */

const DAY = 86_400_000;
export const THROWBACK_MIN_QUIET_DAYS = 60;
export const THROWBACK_MAX_QUIET_DAYS = 120; // older groups are skipped, so launching this doesn't flood people
export const THROWBACK_MIN_EXPENSES = 3;

export async function runRecapThrowbacks(now = new Date()): Promise<{ notifiedGroups: number }> {
  const activity: { _id: unknown; last: Date; count: number }[] = await ExpenseModel.aggregate([
    { $match: { status: "ACTIVE" } },
    { $group: { _id: "$groupId", last: { $max: "$expenseDate" }, count: { $sum: 1 } } },
  ]);

  let notifiedGroups = 0;
  for (const a of activity) {
    const quietDays = (now.getTime() - new Date(a.last).getTime()) / DAY;
    if (a.count < THROWBACK_MIN_EXPENSES || quietDays < THROWBACK_MIN_QUIET_DAYS || quietDays > THROWBACK_MAX_QUIET_DAYS) continue;

    const group: any = await GroupModel.findById(a._id).lean();
    if (!group || group.archivedAt || group.recapNotifiedAt) continue;

    // Mark first: if anything below fails we'd rather miss one nudge than send it twice.
    await GroupModel.updateOne({ _id: group._id }, { $set: { recapNotifiedAt: now } });
    notifiedGroups++;

    try {
      const recap = await buildGroupRecap(String(group._id));
      const members: any[] = await GroupMemberModel.find({ groupId: group._id, status: "ACTIVE" }).lean();
      const users: any[] = await UserModel.find({ _id: { $in: members.map((m) => m.userId) } }).lean();
      const foodie = recap?.awards.find((x) => x.key === "foodie");
      const body = foodie
        ? `Your ${group.name} recap is ready. See who spent the most on food, who paid the most and more.`
        : `Your ${group.name} recap is ready. See who paid the most and how the money was spent.`;
      for (const u of users) {
        if (u.isGuest) {
          if (recap) void emailGuestTripRecap(String(u._id), recap, String(group.createdById));
          continue;
        }
        await notify({
          userId: String(u._id),
          groupId: String(group._id),
          type: "TRIP_RECAP",
          title: `Looking back at ${group.name}`,
          body,
          data: { groupId: String(group._id), screen: "recap" },
        }).catch(() => undefined);
      }
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error(`Recap throwback for group ${String(group._id)} failed:`, (err as Error).message);
    }
  }
  return { notifiedGroups };
}

export function startRecapScheduler() {
  // Once a day at 04:30 UTC (10:00 in India).
  cron.schedule("30 4 * * *", () => {
    runRecapThrowbacks().catch((err) => {
      // eslint-disable-next-line no-console
      console.error("Recap throwback run failed:", err);
    });
  });
}
