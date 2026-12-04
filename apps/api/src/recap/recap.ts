import { ExpenseModel } from "../db/models/Expense";
import { GroupModel, GroupMemberModel } from "../db/models/Group";
import { UserModel } from "../db/models/User";
import { computeGroupBalances } from "../settlements/settlements.router";

/**
 * Group / trip recap ("Goa Wrapped"): totals plus fun awards that are based on
 * spending data only — never on looks or anything personal.
 */

export type RecapCategory = "food" | "groceries" | "rent" | "electricity" | "taxi" | "shopping" | "entertainment" | "general";

const CATEGORY_ALIASES: Record<string, RecapCategory> = {
  food: "food", dinner: "food", lunch: "food", breakfast: "food", restaurant: "food", snacks: "food", drinks: "food",
  cafe: "food", coffee: "food", pizza: "food", swiggy: "food", zomato: "food", meal: "food", meals: "food",
  groceries: "groceries", grocery: "groceries", supermarket: "groceries", vegetables: "groceries",
  rent: "rent", hotel: "rent", stay: "rent", airbnb: "rent", hostel: "rent",
  electricity: "electricity", bills: "electricity", bill: "electricity", wifi: "electricity", internet: "electricity", water: "electricity",
  taxi: "taxi", cab: "taxi", uber: "taxi", ola: "taxi", auto: "taxi", travel: "taxi", transport: "taxi", fuel: "taxi",
  petrol: "taxi", flight: "taxi", train: "taxi", bus: "taxi",
  shopping: "shopping", clothes: "shopping", gifts: "shopping",
  entertainment: "entertainment", movie: "entertainment", movies: "entertainment", party: "entertainment",
  club: "entertainment", tickets: "entertainment", fun: "entertainment",
};

export function recapCategory(raw?: string | null): RecapCategory {
  return CATEGORY_ALIASES[(raw ?? "").trim().toLowerCase()] ?? "general";
}

export interface RecapMember {
  userId: string;
  displayName: string;
  isGuest: boolean;
  paid: number;
  share: number;
  expensesAdded: number;
  netBalance: number;
  byCategory: Partial<Record<RecapCategory, number>>;
}

export interface RecapAward {
  key: string;
  title: string;
  userId: string;
  displayName: string;
  detail: string;
}

export interface GroupRecap {
  group: { id: string; name: string; type: string };
  from: string | null;
  to: string | null;
  days: number;
  totalSpent: number;
  expenseCount: number;
  memberCount: number;
  categories: { category: RecapCategory; amount: number; pct: number }[];
  biggestExpense: { title: string; amount: number; paidBy: string } | null;
  members: RecapMember[];
  awards: RecapAward[];
}

const r2 = (n: number) => Math.round(n * 100) / 100;
export const rupees = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");
const first = (name: string) => name.trim().split(/\s+/)[0] || name;

type MemberStat = Omit<RecapMember, "netBalance">;

/** Pure award picker — unit-testable without a database. */
export function pickAwards(members: (MemberStat & { netBalance: number })[]): RecapAward[] {
  const awards: RecapAward[] = [];
  const top = (score: (m: MemberStat) => number, min = 0.009) => {
    let best: (MemberStat & { netBalance: number }) | null = null;
    for (const m of members) {
      const s = score(m);
      if (s > min && (!best || s > score(best) || (s === score(best) && m.displayName < best.displayName))) best = m;
    }
    return best;
  };
  const add = (key: string, title: string, m: MemberStat | null, detail: (m: MemberStat) => string) => {
    if (m) awards.push({ key, title, userId: m.userId, displayName: m.displayName, detail: detail(m) });
  };
  const cat = (c: RecapCategory) => (m: MemberStat) => m.byCategory[c] ?? 0;

  add("foodie", "Biggest Foodie", top(cat("food")), (m) => `${rupees(cat("food")(m))} of their share on food`);
  add("banker", "The Banker", top((m) => m.paid), (m) => `paid ${rupees(m.paid)} for the group`);
  add("road", "Road Warrior", top(cat("taxi")), (m) => `${rupees(cat("taxi")(m))} on getting around`);
  add("shopping", "Shopping Star", top(cat("shopping")), (m) => `${rupees(cat("shopping")(m))} on shopping`);
  add("party", "Party Starter", top(cat("entertainment")), (m) => `${rupees(cat("entertainment")(m))} on fun`);
  add("bills", "Bill Machine", top((m) => m.expensesAdded, 1), (m) => `added ${m.expensesAdded} expenses`);

  const spenders = members.filter((m) => m.share > 0.009);
  if (spenders.length >= 3) {
    const thrifty = spenders.reduce((a, b) => (b.share < a.share ? b : a));
    add("budget", "Budget Boss", thrifty, (m) => `kept it to ${rupees(m.share)}`);
  }
  const debtor = members.reduce<(MemberStat & { netBalance: number }) | null>((a, m) => (m.netBalance < -1 && (!a || m.netBalance < a.netBalance) ? m : a), null);
  if (debtor) awards.push({ key: "pending", title: "Settle-up Pending", userId: debtor.userId, displayName: debtor.displayName, detail: `${rupees(-debtor.netBalance)} still to settle` });
  return awards;
}

export async function buildGroupRecap(groupId: string): Promise<GroupRecap | null> {
  const group: any = await GroupModel.findById(groupId).lean();
  if (!group) return null;
  const [expenses, memberships, balances] = await Promise.all([
    ExpenseModel.find({ groupId, status: "ACTIVE" }).sort({ expenseDate: 1 }).lean() as Promise<any[]>,
    GroupMemberModel.find({ groupId, status: "ACTIVE" }).lean() as Promise<any[]>,
    computeGroupBalances(groupId),
  ]);
  const users: any[] = await UserModel.find({ _id: { $in: memberships.map((m) => m.userId) } }).lean();
  const userById = new Map(users.map((u) => [String(u._id), u]));

  const stats = new Map<string, MemberStat>();
  for (const m of memberships) {
    const u = userById.get(String(m.userId));
    stats.set(String(m.userId), {
      userId: String(m.userId),
      displayName: u?.displayName ?? "Someone",
      isGuest: !!u?.isGuest,
      paid: 0,
      share: 0,
      expensesAdded: 0,
      byCategory: {},
    });
  }

  const catTotals = new Map<RecapCategory, number>();
  let total = 0;
  let biggest: any = null;
  for (const e of expenses) {
    const c = recapCategory(e.category);
    total += Number(e.amount);
    catTotals.set(c, (catTotals.get(c) ?? 0) + Number(e.amount));
    if (!biggest || Number(e.amount) > Number(biggest.amount)) biggest = e;
    for (const p of e.payers ?? []) {
      const s = stats.get(String(p.userId));
      if (s) s.paid += Number(p.amountPaid);
    }
    for (const p of e.participants ?? []) {
      const s = stats.get(String(p.userId));
      if (!s) continue;
      s.share += Number(p.shareAmount);
      s.byCategory[c] = (s.byCategory[c] ?? 0) + Number(p.shareAmount);
    }
    const creator = stats.get(String(e.createdById));
    if (creator) creator.expensesAdded += 1;
  }

  const netOf = new Map(balances.balances.map((b) => [b.userId, b.netBalance]));
  const members = [...stats.values()].map((m) => ({
    ...m,
    paid: r2(m.paid),
    share: r2(m.share),
    byCategory: Object.fromEntries(Object.entries(m.byCategory).map(([k, v]) => [k, r2(v as number)])),
    netBalance: r2(netOf.get(m.userId) ?? 0),
  }));
  members.sort((a, b) => b.share - a.share);

  const from = expenses[0]?.expenseDate ? new Date(expenses[0].expenseDate) : null;
  const to = expenses.length ? new Date(expenses[expenses.length - 1].expenseDate) : null;
  const days = from && to ? Math.max(1, Math.round((to.getTime() - from.getTime()) / 86_400_000) + 1) : 0;
  const payerName = biggest ? userById.get(String(biggest.payers?.[0]?.userId))?.displayName ?? "Someone" : "";

  return {
    group: { id: String(group._id), name: group.name, type: group.type ?? "CUSTOM" },
    from: from ? from.toISOString() : null,
    to: to ? to.toISOString() : null,
    days,
    totalSpent: r2(total),
    expenseCount: expenses.length,
    memberCount: memberships.length,
    categories: [...catTotals.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([category, amount]) => ({ category, amount: r2(amount), pct: total > 0 ? Math.round((amount / total) * 100) : 0 })),
    biggestExpense: biggest ? { title: String(biggest.title), amount: r2(Number(biggest.amount)), paidBy: first(payerName) } : null,
    members,
    awards: pickAwards(members),
  };
}
