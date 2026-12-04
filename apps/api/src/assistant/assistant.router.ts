import { Router, Response } from "express";
import { z } from "zod";
import { GroupModel, GroupMemberModel } from "../db/models/Group";
import { UserModel } from "../db/models/User";
import { ExpenseModel } from "../db/models/Expense";
import { AuthedRequest, requireAuth } from "../auth/auth.router";
import { computeGroupBalances } from "../settlements/settlements.router";
import { assistantReply, AiInvalidInputError, AssistantContext } from "../services/ai";

/**
 * POST /assistant/chat — talk to Buddy. Read-only: Buddy can explain balances
 * and the app, never change data. The AI sees first names and amounts only.
 */
export const assistantRouter = Router();
assistantRouter.use(requireAuth);

const chatSchema = z.object({
  message: z.string().trim().min(1).max(500),
  mode: z.enum(["help", "roast"]).default("help"),
  history: z
    .array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(1000) }))
    .max(12)
    .default([]),
});

const HOURLY_LIMIT = 30;
const usage = new Map<string, number[]>();
function allow(userId: string): boolean {
  const now = Date.now();
  const recent = (usage.get(userId) ?? []).filter((t) => now - t < 3_600_000);
  if (recent.length >= HOURLY_LIMIT) {
    usage.set(userId, recent);
    return false;
  }
  recent.push(now);
  usage.set(userId, recent);
  return true;
}
/** Test helper. */
export function resetAssistantLimits() {
  usage.clear();
}

const first = (name?: string | null) => (name ?? "").trim().split(/\s+/)[0] || "Someone";
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Snapshot of the user's money for Buddy — first names and amounts only. */
export async function buildAssistantContext(userId: string): Promise<AssistantContext> {
  const user = await UserModel.findById(userId).lean();
  const memberships = await GroupMemberModel.find({ userId, status: "ACTIVE" }).lean();
  const groupIds = memberships.map((m) => m.groupId).slice(0, 20);
  const groups = await GroupModel.find({ _id: { $in: groupIds } }).lean();
  const groupName = new Map(groups.map((g: any) => [String(g._id), g.name as string]));

  const ctxGroups: AssistantContext["groups"] = [];
  const settlements: AssistantContext["settlements"] = [];
  let youOwe = 0;
  let youAreOwed = 0;
  for (const g of groups as any[]) {
    const { balances, settlements: plan, nameById, memberCount } = await computeGroupBalances(String(g._id));
    const mine = balances.find((b) => b.userId === userId)?.netBalance ?? 0;
    ctxGroups.push({ name: g.name, yourBalance: round2(mine), members: memberCount });
    for (const s of plan) {
      if (s.fromUserId === userId) {
        youOwe += s.amount;
        settlements.push({ direction: "you_owe", person: first(nameById.get(s.toUserId)), group: g.name, amount: round2(s.amount) });
      } else if (s.toUserId === userId) {
        youAreOwed += s.amount;
        settlements.push({ direction: "owes_you", person: first(nameById.get(s.fromUserId)), group: g.name, amount: round2(s.amount) });
      }
    }
  }

  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const expenses = (await ExpenseModel.find({ groupId: { $in: groupIds }, status: "ACTIVE" })
    .sort({ expenseDate: -1 })
    .limit(200)
    .lean()) as any[];

  const shareOf = (e: any) => Number(e.participants?.find((p: any) => String(p.userId) === userId)?.shareAmount ?? 0);
  const byCategory = new Map<string, number>();
  let monthShare = 0;
  let monthCount = 0;
  for (const e of expenses) {
    if (new Date(e.expenseDate) < monthStart) continue;
    const share = shareOf(e);
    if (share <= 0) continue;
    monthShare += share;
    monthCount += 1;
    byCategory.set(e.category ?? "general", (byCategory.get(e.category ?? "general") ?? 0) + share);
  }

  const payerIds = [...new Set(expenses.slice(0, 5).map((e) => String(e.payers?.[0]?.userId)))];
  const payers = await UserModel.find({ _id: { $in: payerIds } }).lean();
  const payerName = new Map(payers.map((u: any) => [String(u._id), u.displayName as string]));

  return {
    firstName: first((user as any)?.displayName),
    totals: { youOwe: round2(youOwe), youAreOwed: round2(youAreOwed), net: round2(youAreOwed - youOwe) },
    groups: ctxGroups,
    settlements: settlements.slice(0, 20),
    thisMonth: {
      yourShare: round2(monthShare),
      count: monthCount,
      topCategories: [...byCategory.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([category, amount]) => ({ category, amount: round2(amount) })),
    },
    recent: expenses.slice(0, 5).map((e) => {
      const payerId = String(e.payers?.[0]?.userId);
      return {
        title: String(e.title).slice(0, 80),
        amount: round2(e.amount),
        yourShare: round2(shareOf(e)),
        group: groupName.get(String(e.groupId)) ?? "a group",
        date: new Date(e.expenseDate).toISOString().slice(0, 10),
        paidBy: payerId === userId ? "you" : first(payerName.get(payerId)),
      };
    }),
  };
}

assistantRouter.post("/chat", async (req: AuthedRequest, res: Response) => {
  const parsed = chatSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Please type or say a question (up to 500 characters)." });
  if (!allow(req.userId!)) {
    return res.status(429).json({ error: "Buddy needs a short break — you've sent a lot of messages this hour. Try again soon." });
  }
  try {
    const context = await buildAssistantContext(req.userId!);
    const result = await assistantReply(parsed.data.message, context, { mode: parsed.data.mode, history: parsed.data.history });
    return res.json(result);
  } catch (err) {
    if (err instanceof AiInvalidInputError) return res.status(422).json({ error: err.message });
    // eslint-disable-next-line no-console
    console.error("Error in /assistant/chat:", (err as Error).message);
    return res.status(500).json({ error: "Buddy couldn't answer right now. Please try again." });
  }
});
