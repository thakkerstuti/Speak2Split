/**
 * Natural Language Expense Parser — pure, network-free pieces.
 *
 * Converts a raw utterance (typed or transcribed from voice) into a
 * structured, but NOT yet person-resolved, expense draft. Name resolution
 * is deliberately a separate downstream step (see resolution/name-resolver.ts)
 * — this parser only extracts *raw name mentions* as strings; it never
 * decides which actual person a spoken first name refers to.
 *
 * Provider calls (Gemini, Groq, OpenAI, DeepSeek) live ONLY in the API's AI
 * service layer (apps/api/src/services/ai). This module provides the prompt,
 * the LlmClient contract, output normalization and the offline heuristic.
 */

export interface ParsedExpenseDraft {
  title: string;
  amount: number | null;
  currency: string;
  category: string;
  /** Raw name mentions exactly as spoken — NOT resolved to user IDs. */
  payerMentions: RawPayerMention[];
  participantMentions: string[]; // includes "me"/"I" as a literal token; resolved by caller
  splitMethod: "EQUAL" | "EXACT" | "PERCENTAGE" | "SHARES";
  exactShares?: Record<string, number>; // rawMention -> amount, only if EXACT stated explicitly
  percentageShares?: Record<string, number>;
  shareUnits?: Record<string, number>;
  dateHint: string | null; // e.g. "yesterday", "2024-06-01" — resolved by caller to an actual Date
  notes: string | null;
  recurring: {
    isRecurring: boolean;
    frequency?: "DAILY" | "WEEKLY" | "BIWEEKLY" | "MONTHLY" | "YEARLY";
  };
  parseConfidence: number; // 0-1, overall confidence the model has in this extraction
  ambiguityNotes: string[]; // anything the model flagged as unclear
}

export interface RawPayerMention {
  mention: string; // "me" or a name exactly as spoken
  amountPaid: number | null; // null if not explicitly stated (implies "the rest" or needs inference)
}

export const EXPENSE_PARSER_SYSTEM_PROMPT = `You are the expense-parsing engine inside Speak2Split, a shared-expense app.
Extract a structured expense from the user's natural-language sentence about a shared expense.

Rules:
- Output ONLY valid JSON matching the schema below. No prose, no markdown fences.
- Never guess a specific full name if the user only said a first name — copy the mention exactly as spoken. A separate system resolves who that actually is.
- "me"/"I"/"myself" should be included as the literal string "me" in payerMentions/participantMentions — do not try to resolve it.
- If the split method is not stated, default to "EQUAL".
- If amount or payer breakdown is genuinely ambiguous, lower parseConfidence and add a note to ambiguityNotes — do not invent numbers.
- dateHint should capture relative or absolute date language exactly as implied ("yesterday", "last Friday", "2024-06-01"), or null if the expense is for today/unspecified.
- category should be a short lowercase label (e.g. "electricity", "groceries", "hotel", "taxi", "rent", "general").
- Only PEOPLE go in payerMentions, participantMentions and the share maps. What the money was spent on (a ride, a meal, a bill, a purchase, or a vague word like "something") is never a person — it belongs in the title. When a list of people the user knows is given, names from that list are people; other words usually are not.
- A sentence may say that any number of people each paid their own amount, in any order and wording. That is ONE expense: amount is the SUM of every amount paid, payerMentions lists every payer with exactly the amount they paid, and the title briefly names what was bought. Use category "general" when the purchases differ.
- participantMentions lists the people who share the cost only when the sentence says who shares it. Paying does not by itself make someone a participant. If the sentence doesn't say who shares it, return [] — the app then splits it across the whole group.

JSON schema:
{
  "title": string,
  "amount": number | null,
  "currency": string,           // ISO code, default "INR" unless stated otherwise
  "category": string,
  "payerMentions": [{ "mention": string, "amountPaid": number | null }],
  "participantMentions": string[],
  "splitMethod": "EQUAL" | "EXACT" | "PERCENTAGE" | "SHARES",
  "exactShares": { [mention: string]: number } | null,
  "percentageShares": { [mention: string]: number } | null,
  "shareUnits": { [mention: string]: number } | null,
  "dateHint": string | null,
  "notes": string | null,
  "recurring": { "isRecurring": boolean, "frequency": "DAILY"|"WEEKLY"|"BIWEEKLY"|"MONTHLY"|"YEARLY"|null },
  "parseConfidence": number,
  "ambiguityNotes": string[]
}`;

export interface LlmClient {
  /** Returns the raw text content of the model's response. */
  complete(system: string, userMessage: string): Promise<string>;
}

export class ExpenseParseError extends Error {
  constructor(message: string, public readonly rawResponse?: string) {
    super(message);
    this.name = "ExpenseParseError";
  }
}

export function stripCodeFences(text: string): string {
  return text
    .trim()
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/, "")
    .trim();
}

const SELF_WORDS = new Set(["me", "i", "myself", "my", "mine"]);

/**
 * Words that describe what money was spent on (or are filler), never a person.
 * Used to stop an item the money was spent on from becoming a group member.
 */
export const NON_PERSON_WORDS = new Set([
  // travel
  "auto", "autos", "rickshaw", "cab", "cabs", "taxi", "uber", "ola", "rapido", "bus", "train", "metro", "flight",
  "flights", "ticket", "tickets", "toll", "parking", "petrol", "diesel", "fuel", "ride", "travel", "trip",
  // food & drink
  "food", "dinner", "lunch", "breakfast", "brunch", "snack", "snacks", "tea", "chai", "coffee", "drinks", "drink",
  "beer", "alcohol", "pizza", "biryani", "cake", "icecream", "swiggy", "zomato", "cafe", "restaurant", "meal", "meals",
  // home & bills
  "groceries", "grocery", "vegetables", "veggies", "fruits", "milk", "rent", "electricity", "bill", "bills", "wifi",
  "internet", "recharge", "water", "gas", "maid", "cook", "cleaning", "maintenance", "laundry",
  // other spending
  "hotel", "stay", "room", "airbnb", "movie", "movies", "shopping", "clothes", "medicine", "medicines", "gift",
  "gifts", "party", "games", "stuff", "things", "items", "misc", "miscellaneous", "expense", "expenses",
  // vague / filler
  "something", "anything", "everything", "nothing", "other", "others", "else", "it", "that", "this", "these",
  "those", "them", "us", "we", "they", "all", "everyone", "everybody", "both", "each", "the", "a", "an", "and",
  "or", "for", "on", "of", "rs", "rupees", "inr", "total", "amount", "paid", "split", "same", "too", "also",
]);

export function isSelfMention(mention: string): boolean {
  return SELF_WORDS.has(mention.trim().toLowerCase());
}

/**
 * True unless the mention is clearly not a person (an item, a filler word or a
 * number). A name the user actually knows always counts as a person, even one
 * that is also an everyday word, when it is in knownNames.
 */
export function looksLikePerson(mention: string, knownNames: string[] = []): boolean {
  const m = mention.trim().toLowerCase();
  if (!m) return false;
  if (SELF_WORDS.has(m)) return true;
  const known = new Set<string>();
  for (const n of knownNames) {
    const lower = n.trim().toLowerCase();
    if (!lower) continue;
    known.add(lower);
    known.add(lower.split(/\s+/)[0]);
  }
  if (known.has(m) || known.has(m.split(/\s+/)[0])) return true;
  const words = m.split(/[\s-]+/).filter(Boolean);
  return !words.every((w) => NON_PERSON_WORDS.has(w) || /^[\d₹$.,]+$/.test(w));
}

type MentionDraft = Pick<ParsedExpenseDraft, "payerMentions" | "participantMentions" | "ambiguityNotes"> &
  Partial<Pick<ParsedExpenseDraft, "exactShares" | "percentageShares" | "shareUnits">>;

/**
 * Removes mentions that aren't people (what the money was spent on) from every
 * people list in the draft, and notes what was ignored. Returns a new draft.
 */
export function dropNonPersonMentions<T extends MentionDraft>(draft: T, knownNames: string[] = []): T {
  const dropped = new Set<string>();
  const keep = (m: string) => {
    const ok = looksLikePerson(m, knownNames);
    if (!ok) dropped.add(m);
    return ok;
  };
  const filterMap = (map?: Record<string, number> | null) => {
    if (!map) return map ?? undefined;
    const out = Object.fromEntries(Object.entries(map).filter(([k]) => keep(k)));
    return Object.keys(out).length ? out : undefined;
  };
  const next: T = {
    ...draft,
    payerMentions: draft.payerMentions.filter((p) => keep(p.mention)),
    participantMentions: draft.participantMentions.filter(keep),
    exactShares: filterMap(draft.exactShares),
    percentageShares: filterMap(draft.percentageShares),
    shareUnits: filterMap(draft.shareUnits),
  };
  if (dropped.size) {
    next.ambiguityNotes = [
      ...draft.ambiguityNotes,
      `Ignored ${[...dropped].map((d) => `"${d}"`).join(", ")} — that's what the money was for, not a person.`,
    ];
  }
  return next;
}

// Accepts plain (2000, 1200.50) and grouped amounts in both Western (2,000)
// and Indian (1,20,000) styles. Commas are removed before parsing, so "2,000"
// is 2000 and never 2.
const AMOUNT_SRC = String.raw`(\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)`;
const toAmount = (s: string) => parseFloat(s.replace(/,/g, ""));
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

function categoryOf(text: string): string {
  if (/grocery|supermarket|mart|food/i.test(text)) return "groceries";
  if (/electricity|bill|power|utility/i.test(text)) return "electricity";
  if (/cab|uber|ola|taxi|auto|ride/i.test(text)) return "taxi";
  if (/dinner|lunch|breakfast|swiggy|zomato|cafe|coffee|drinks|beer|pizza/i.test(text)) return "food";
  if (/rent|flat|apartment/i.test(text)) return "rent";
  if (/hotel|stay|resort/i.test(text)) return "hotel";
  return "general";
}

/**
 * Offline, keyword-based extraction used when no AI provider is reachable.
 * Its output is a best guess — callers must always ask the user to confirm it.
 */
export function heuristicExpenseDraft(utterance: string, knownNames: string[] = []): ParsedExpenseDraft {
  const text = utterance.trim();

  // "<name> paid <amount> …" any number of times → one payer each.
  const payerMentions: RawPayerMention[] = [];
  const paidBy = new RegExp(String.raw`\b([A-Za-z]+)\s+(?:paid|spent|gave)\s+(?:rs\.?\s*|₹\s*|inr\s*)?` + AMOUNT_SRC, "gi");
  for (const match of text.matchAll(paidBy)) {
    const who = isSelfMention(match[1]) ? "me" : capitalize(match[1]);
    if (!looksLikePerson(who, knownNames)) continue;
    payerMentions.push({ mention: who, amountPaid: toAmount(match[2]) });
  }

  let amount: number | null;
  if (payerMentions.length) {
    amount = Math.round(payerMentions.reduce((s, p) => s + (p.amountPaid ?? 0), 0) * 100) / 100;
  } else {
    const first = text.match(new RegExp(AMOUNT_SRC));
    amount = first ? toAmount(first[1]) : null;
    payerMentions.push({ mention: "me", amountPaid: amount });
  }

  // What each amount was for ("for X", "on X") — items, never people.
  const items = [...text.matchAll(/\b(?:for|on)\s+(?:the\s+)?([A-Za-z]+)/gi)].map((m) => m[1].toLowerCase());
  const multiPayer = payerMentions.length > 1;

  let category = categoryOf(text);
  if (multiPayer) {
    const categories = new Set(items.map(categoryOf));
    category = categories.size === 1 ? [...categories][0] : "general";
  }

  let title: string;
  if (multiPayer && items.length) {
    const named = [...new Set(items.map((i) => (/^(something|anything|other|others|else|it|that|this)$/.test(i) ? "other" : i)))];
    title =
      named.length > 4
        ? "Shared expenses"
        : capitalize(named.length > 1 ? `${named.slice(0, -1).join(", ")} and ${named[named.length - 1]}` : named[0]);
  } else {
    const words = text.split(/\s+/);
    if (words.length > 0 && words.length <= 6) {
      title = text;
    } else {
      const categoryWord = words.find((w) => /dinner|lunch|cab|groceries|rent|coffee|pizza|uber|bill/i.test(w));
      title = categoryWord ? `${capitalize(categoryWord)} Expense` : "Voice Expense";
    }
  }

  // People who share it: only those named with "with" / "between" / "and".
  // Nobody named → [] and the app splits it across the whole group.
  const shared: string[] = [];
  for (const m of text.matchAll(/\b(?:with|and|between)\s+([A-Za-z]+)\b/gi)) {
    const name = m[1];
    if (isSelfMention(name) || !looksLikePerson(name, knownNames)) continue;
    if (payerMentions.some((p) => p.mention.toLowerCase() === name.toLowerCase())) continue;
    const clean = capitalize(name);
    if (!shared.includes(clean)) shared.push(clean);
  }
  const participantMentions = shared.length ? ["me", ...shared] : [];

  return {
    title,
    amount,
    currency: "INR",
    category,
    payerMentions,
    participantMentions,
    splitMethod: "EQUAL",
    dateHint: null,
    notes: null,
    recurring: { isRecurring: false },
    parseConfidence: amount ? 0.8 : 0.4,
    ambiguityNotes: ["Extracted offline without AI — please check every field."],
  };
}

export async function parseExpenseUtterance(
  utterance: string,
  llm: LlmClient
): Promise<ParsedExpenseDraft> {
  if (!utterance || utterance.trim().length === 0) {
    throw new ExpenseParseError("Empty utterance provided to expense parser");
  }

  const raw = await llm.complete(EXPENSE_PARSER_SYSTEM_PROMPT, utterance);
  const cleaned = stripCodeFences(raw);

  let parsed: ParsedExpenseDraft;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    throw new ExpenseParseError(`Model did not return valid JSON: ${(err as Error).message}`, raw);
  }

  // Defensive normalization — never trust the model's output shape blindly.
  if (!parsed.title || typeof parsed.title !== "string") parsed.title = "Expense";
  if (!Array.isArray(parsed.payerMentions)) parsed.payerMentions = [];
  if (!Array.isArray(parsed.participantMentions)) parsed.participantMentions = [];
  if (!["EQUAL", "EXACT", "PERCENTAGE", "SHARES"].includes(parsed.splitMethod)) {
    parsed.splitMethod = "EQUAL";
  }
  if (!parsed.currency) parsed.currency = "INR";
  if (!parsed.category) parsed.category = "general";
  if (typeof parsed.parseConfidence !== "number") parsed.parseConfidence = 0.5;
  if (!Array.isArray(parsed.ambiguityNotes)) parsed.ambiguityNotes = [];
  if (!parsed.recurring || typeof parsed.recurring !== "object") {
    parsed.recurring = { isRecurring: false };
  }

  return parsed;
}

