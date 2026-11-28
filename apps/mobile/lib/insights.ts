import { normalizeCategory } from "./format";

export interface ExpenseLike {
  amount: number | string;
  category?: string | null;
  expenseDate: string;
  participants?: { userId: string; shareAmount?: number | string }[];
}

export interface MonthInsight {
  /** Your share of this month's expenses (what it cost you, not what you paid). */
  myShare: number;
  count: number;
  /** Your share by category, largest first. */
  byCategory: { category: string; amount: number }[];
  /** Your share last month, for the comparison line. */
  lastMonthShare: number;
}

const sameMonth = (d: Date, ref: Date) => d.getFullYear() === ref.getFullYear() && d.getMonth() === ref.getMonth();

/** Your share of an expense: your participant row, or 0 if you weren't in it. */
export function myShareOf(e: ExpenseLike, myId: string | undefined): number {
  if (!myId) return 0;
  const row = e.participants?.find((p) => String(p.userId) === myId);
  const n = Number(row?.shareAmount ?? 0);
  return Number.isFinite(n) ? n : 0;
}

export function monthInsight(expenses: ExpenseLike[], myId: string | undefined, now = new Date()): MonthInsight {
  const lastMonthRef = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const byCat = new Map<string, number>();
  let myShare = 0;
  let lastMonthShare = 0;
  let count = 0;
  for (const e of expenses) {
    const d = new Date(e.expenseDate);
    if (Number.isNaN(d.getTime())) continue;
    const share = myShareOf(e, myId);
    if (sameMonth(d, now)) {
      if (share <= 0) continue;
      count++;
      myShare += share;
      const cat = normalizeCategory(e.category);
      byCat.set(cat, (byCat.get(cat) ?? 0) + share);
    } else if (sameMonth(d, lastMonthRef)) {
      lastMonthShare += share;
    }
  }
  const round = (n: number) => Math.round(n * 100) / 100;
  return {
    myShare: round(myShare),
    count,
    lastMonthShare: round(lastMonthShare),
    byCategory: [...byCat.entries()]
      .map(([category, amount]) => ({ category, amount: round(amount) }))
      .sort((a, b) => b.amount - a.amount),
  };
}
