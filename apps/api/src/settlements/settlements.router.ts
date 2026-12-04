import { Router, Response } from "express";
import { z } from "zod";
import mongoose from "mongoose";
import { ExpenseModel } from "../db/models/Expense";
import { SettlementModel } from "../db/models/Settlement";
import { GroupMemberModel } from "../db/models/Group";
import { UserModel } from "../db/models/User";
import { AuthedRequest, requireAuth } from "../auth/auth.router";
import { assertMembership } from "../groups/groups.router";
import { objectId, validateObjectIdParams } from "../validation";
import { computeSettlementPlan, LedgerLine } from "@speak2split/shared";
import { broadcastToGroup } from "../realtime/socket";
import { notify } from "../notifications/notification.service";

export const settlementsRouter = Router();
settlementsRouter.use(requireAuth);
validateObjectIdParams(settlementsRouter, "groupId", "settlementId");

/**
 * Live balances + minimized settlement plan for one group. Shared by the
 * balances route and Buddy (the assistant), so both always agree.
 */
export async function computeGroupBalances(groupId: string) {
  const groupObjectId = new mongoose.Types.ObjectId(groupId);

  // Aggregate total paid per user by unwinding the embedded payers array
  // across every active expense in this group.
  const paidAgg = await ExpenseModel.aggregate([
    { $match: { groupId: groupObjectId, status: "ACTIVE" } },
    { $unwind: "$payers" },
    { $group: { _id: "$payers.userId", totalPaid: { $sum: "$payers.amountPaid" } } },
  ]);
  const owedAgg = await ExpenseModel.aggregate([
    { $match: { groupId: groupObjectId, status: "ACTIVE" } },
    { $unwind: "$participants" },
    { $group: { _id: "$participants.userId", totalOwed: { $sum: "$participants.shareAmount" } } },
  ]);

  const completedSettlements = await SettlementModel.find({ groupId, status: "COMPLETED" }).lean();

  const members = await GroupMemberModel.find({ groupId, status: "ACTIVE" }).lean();
  const users = await UserModel.find({ _id: { $in: members.map((m) => m.userId) } }).lean();
  const nameById = new Map<string, string>(users.map((u) => [String(u._id), u.displayName]));

  const paidMap = new Map(paidAgg.map((r) => [String(r._id), r.totalPaid as number]));
  const owedMap = new Map(owedAgg.map((r) => [String(r._id), r.totalOwed as number]));

  // Completed settlements move money directly between the two parties,
  // independent of the expense ledger — apply them as paid/owed adjustments.
  for (const s of completedSettlements) {
    const from = String(s.fromUserId);
    const to = String(s.toUserId);
    paidMap.set(from, (paidMap.get(from) ?? 0) + s.amount);
    owedMap.set(to, (owedMap.get(to) ?? 0) + s.amount);
  }

  const lines: LedgerLine[] = members.map((m) => {
    const id = String(m.userId);
    return { userId: id, totalPaid: paidMap.get(id) ?? 0, totalOwed: owedMap.get(id) ?? 0 };
  });

  const { balances, settlements } = computeSettlementPlan(lines);
  return { balances, settlements, nameById, memberCount: members.length };
}

/** GET /settlements/group/:groupId/balances — live balances + minimized settlement plan */
settlementsRouter.get("/group/:groupId/balances", async (req: AuthedRequest, res: Response) => {
  const isMember = await assertMembership(req.params.groupId, req.userId!);
  if (!isMember) return res.status(403).json({ error: "Not a member of this group" });

  const { balances, settlements, nameById } = await computeGroupBalances(req.params.groupId);

  return res.json({
    balances: balances.map((b) => ({ ...b, displayName: nameById.get(b.userId) })),
    suggestedSettlements: settlements.map((s) => ({
      ...s,
      fromDisplayName: nameById.get(s.fromUserId),
      toDisplayName: nameById.get(s.toUserId),
    })),
  });
});

const createSettlementSchema = z.object({
  groupId: objectId,
  toUserId: objectId,
  amount: z.number().positive(),
  method: z.enum(["CASH", "UPI", "BANK_TRANSFER", "OTHER"]).default("CASH"),
  note: z.string().optional(),
});

settlementsRouter.post("/", async (req: AuthedRequest, res: Response) => {
  const parsed = createSettlementSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Validation failed", details: parsed.error.flatten() });
  const { groupId, toUserId, amount, method, note } = parsed.data;

  const isMember = await assertMembership(groupId, req.userId!);
  if (!isMember) return res.status(403).json({ error: "Not a member of this group" });

  if (toUserId === req.userId) {
    return res.status(400).json({ error: "You can't record a payment to yourself" });
  }
  // The recipient must be an active member of the same group.
  if (!(await assertMembership(groupId, toUserId))) {
    return res.status(400).json({ error: "The person you're paying isn't an active member of this group", code: "NOT_A_MEMBER" });
  }

  const settlement = await SettlementModel.create({
    groupId,
    fromUserId: req.userId,
    toUserId,
    amount,
    method,
    note,
    status: "PENDING",
  });

  broadcastToGroup(groupId, "settlement_created", settlement.toJSON());
  return res.status(201).json(settlement.toJSON());
});

settlementsRouter.post("/:settlementId/complete", async (req: AuthedRequest, res: Response) => {
  const settlement = await SettlementModel.findById(req.params.settlementId);
  if (!settlement) return res.status(404).json({ error: "Settlement not found" });

  const isMember = await assertMembership(String(settlement.groupId), req.userId!);
  if (!isMember) return res.status(403).json({ error: "Not a member of this group" });

  // Only the two parties to the payment may mark it complete — not any other
  // group member.
  const isParty = String(settlement.fromUserId) === req.userId || String(settlement.toUserId) === req.userId;
  if (!isParty) {
    return res.status(403).json({ error: "Only the payer or the recipient can complete this settlement" });
  }

  if (settlement.status !== "PENDING") {
    return res.status(409).json({ error: `Settlement is already ${settlement.status}` });
  }

  settlement.status = "COMPLETED";
  settlement.completedAt = new Date();
  await settlement.save();

  broadcastToGroup(String(settlement.groupId), "settlement_completed", settlement.toJSON());

  notify({
    userId: String(settlement.toUserId),
    groupId: String(settlement.groupId),
    type: "SETTLEMENT_COMPLETED",
    title: "Settlement received",
    body: `₹${settlement.amount.toFixed(2)} settlement marked complete`,
    data: { settlementId: String(settlement._id) },
  }).catch((err) => console.error("Failed to send settlement_completed notification:", err));

  return res.json(settlement.toJSON());
});
