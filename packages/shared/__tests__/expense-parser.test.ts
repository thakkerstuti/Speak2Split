import {
  parseExpenseUtterance,
  ExpenseParseError,
  LlmClient,
  heuristicExpenseDraft,
  looksLikePerson,
  dropNonPersonMentions,
} from "../src/parsing/expense-parser";

class FakeLlmClient implements LlmClient {
  constructor(private readonly response: string) {}
  async complete(): Promise<string> {
    return this.response;
  }
}

describe("expense parser", () => {
  it("parses a well-formed model response for a simple statement", async () => {
    const fake = new FakeLlmClient(
      JSON.stringify({
        title: "Electricity",
        amount: 2400,
        currency: "INR",
        category: "electricity",
        payerMentions: [{ mention: "me", amountPaid: 2400 }],
        participantMentions: ["me", "Vanshika", "Ishika"],
        splitMethod: "EQUAL",
        exactShares: null,
        percentageShares: null,
        shareUnits: null,
        dateHint: null,
        notes: null,
        recurring: { isRecurring: false },
        parseConfidence: 0.95,
        ambiguityNotes: [],
      })
    );

    const draft = await parseExpenseUtterance("I paid 2400 for electricity. Me, Vanshika and Ishika are splitting it.", fake);
    expect(draft.amount).toBe(2400);
    expect(draft.participantMentions).toEqual(["me", "Vanshika", "Ishika"]);
    expect(draft.splitMethod).toBe("EQUAL");
  });

  it("strips markdown code fences some models wrap JSON in", async () => {
    const fake = new FakeLlmClient(
      "```json\n" +
        JSON.stringify({
          title: "Groceries",
          amount: 500,
          currency: "INR",
          category: "groceries",
          payerMentions: [{ mention: "me", amountPaid: 500 }],
          participantMentions: ["me"],
          splitMethod: "EQUAL",
          dateHint: null,
          notes: null,
          recurring: { isRecurring: false },
          parseConfidence: 0.9,
          ambiguityNotes: [],
        }) +
        "\n```"
    );
    const draft = await parseExpenseUtterance("I paid 500 for groceries", fake);
    expect(draft.title).toBe("Groceries");
  });

  it("normalizes a malformed/partial response defensively rather than crashing", async () => {
    const fake = new FakeLlmClient(JSON.stringify({ amount: 1000 }));
    const draft = await parseExpenseUtterance("something ambiguous", fake);
    expect(draft.title).toBe("Expense");
    expect(draft.splitMethod).toBe("EQUAL");
    expect(draft.currency).toBe("INR");
    expect(Array.isArray(draft.payerMentions)).toBe(true);
  });

  it("throws ExpenseParseError on genuinely invalid JSON", async () => {
    const fake = new FakeLlmClient("this is not json at all");
    await expect(parseExpenseUtterance("test", fake)).rejects.toThrow(ExpenseParseError);
  });

  it("rejects empty utterances before calling the model", async () => {
    const fake = new FakeLlmClient("{}");
    await expect(parseExpenseUtterance("   ", fake)).rejects.toThrow(ExpenseParseError);
  });

  it("captures multi-payer statements", async () => {
    const fake = new FakeLlmClient(
      JSON.stringify({
        title: "Hotel",
        amount: 2500,
        currency: "INR",
        category: "hotel",
        payerMentions: [
          { mention: "Vanshika", amountPaid: 1000 },
          { mention: "me", amountPaid: 1500 },
        ],
        participantMentions: ["me", "Vanshika"],
        splitMethod: "EQUAL",
        dateHint: null,
        notes: null,
        recurring: { isRecurring: false },
        parseConfidence: 0.92,
        ambiguityNotes: [],
      })
    );
    const draft = await parseExpenseUtterance("Vanshika paid 1000 and I paid 1500 for the hotel.", fake);
    expect(draft.payerMentions).toHaveLength(2);
    expect(draft.payerMentions.reduce((s, p) => s + (p.amountPaid ?? 0), 0)).toBe(2500);
  });
});

describe("offline heuristic (used by the API only when no AI provider is reachable)", () => {
  it("extracts amount, category and mentioned people", () => {
    const draft = heuristicExpenseDraft("Dinner 500 with Rahul");
    expect(draft.amount).toBe(500);
    expect(draft.category).toBe("food");
    expect(draft.splitMethod).toBe("EQUAL");
    expect(draft.participantMentions).toEqual(["me", "Rahul"]);
    expect(draft.ambiguityNotes[0]).toMatch(/offline/);
  });

  // Payer sentences are generated from data, so no single example is baked in.
  const NAMES = ["Asha", "Dev", "Kiran", "Meera", "Neel", "Priya", "Rohan", "Sara", "Tanvi", "Yash", "Zoya", "Omar", "Lina", "Arjun"];
  const ITEMS = ["cab", "lunch", "tickets", "snacks", "petrol", "groceries", "parking", "dessert", "something"];
  const VERBS = ["paid", "spent", "gave"];
  const JOINERS = [" and ", ", ", ", then ", " and also "];
  const payersOf = (count: number) => [
    { who: "me", amt: 75 },
    ...NAMES.slice(0, count - 1).map((who, i) => ({ who, amt: 40 + i * 37 + (i % 2 ? 0.5 : 0) })),
  ];
  const sentenceOf = (payers: { who: string; amt: number }[]) =>
    payers
      .map((p, i) => `${i ? JOINERS[i % JOINERS.length] : ""}${p.who === "me" ? "I" : p.who} ${VERBS[i % VERBS.length]} ${p.amt} for ${ITEMS[i % ITEMS.length]}`)
      .join("");
  const sumOf = (payers: { amt: number }[]) => Math.round(payers.reduce((s, p) => s + p.amt, 0) * 100) / 100;

  for (const count of [2, 3, 6, 10, 15]) {
    it(`reads ${count} payers from one sentence and totals what they paid`, () => {
      const payers = payersOf(count);
      const draft = heuristicExpenseDraft(sentenceOf(payers), NAMES);
      expect(draft.payerMentions).toEqual(payers.map((p) => ({ mention: p.who, amountPaid: p.amt })));
      expect(draft.amount).toBe(sumOf(payers));
      // Nobody was said to share it → the app splits it across the whole group.
      expect(draft.participantMentions).toEqual([]);
      const people = draft.payerMentions.map((p) => p.mention.toLowerCase());
      for (const item of ITEMS) expect(people).not.toContain(item);
    });
  }

  it("works when I am not the first payer, or not a payer at all", () => {
    const draft = heuristicExpenseDraft("Kiran paid 300 for tickets and Omar spent 200 on snacks", NAMES);
    expect(draft.payerMentions).toEqual([
      { mention: "Kiran", amountPaid: 300 },
      { mention: "Omar", amountPaid: 200 },
    ]);
    expect(draft.amount).toBe(500);
  });

  it("titles a mixed purchase from its items and files it as general", () => {
    const draft = heuristicExpenseDraft("I paid 50 for parking and Lina paid 90 for dessert", NAMES);
    expect(draft.title).toBe("Parking and dessert");
    expect(draft.category).toBe("general");
  });

  it("never turns what the money was for into a person", () => {
    for (const item of ["cab", "food", "drinks", "something", "petrol"]) {
      const draft = heuristicExpenseDraft(`I paid 300 for ${item}`);
      const people = [...draft.participantMentions, ...draft.payerMentions.map((p) => p.mention)];
      expect(people.filter((p) => p !== "me")).toEqual([]);
    }
  });

  it("keeps names that contain 'i' or 'me' (the old check dropped them)", () => {
    expect(heuristicExpenseDraft("Dinner 900 with Priya and Meera").participantMentions).toEqual(["me", "Priya", "Meera"]);
  });

  it("reads comma-grouped amounts in full (2,000 is 2000, never 2)", () => {
    expect(heuristicExpenseDraft("i spent 2,000 on food").amount).toBe(2000);
    expect(heuristicExpenseDraft("Rent 2,400 split with Rahul").amount).toBe(2400);
    expect(heuristicExpenseDraft("dinner 1,20,000 with Aisha").amount).toBe(120000);
    expect(heuristicExpenseDraft("paid 1,250.50 for cab").amount).toBe(1250.5);
    expect(heuristicExpenseDraft("paid ₹1200.50 for cab").amount).toBe(1200.5);
    expect(heuristicExpenseDraft("coffee 80").amount).toBe(80);
  });
});

describe("looksLikePerson / dropNonPersonMentions", () => {
  it("treats item and filler words as not people, real names as people", () => {
    for (const w of ["cab", "Cab", "food", "something", "something else", "cab ride", "500", "₹120"]) {
      expect(looksLikePerson(w)).toBe(false);
    }
    for (const w of ["me", "I", "Neel", "Tanvi", "Rahul Sharma"]) expect(looksLikePerson(w)).toBe(true);
  });

  it("keeps a known person even if their name is an everyday word", () => {
    expect(looksLikePerson("Ride")).toBe(false);
    expect(looksLikePerson("Ride", ["Ride Kapoor"])).toBe(true);
  });

  it("removes item mentions from payers, participants and share maps, with a note", () => {
    const out = dropNonPersonMentions({
      payerMentions: [
        { mention: "me", amountPaid: 80 },
        { mention: "taxi", amountPaid: 80 },
      ],
      participantMentions: ["me", "taxi", "Neel"],
      exactShares: { me: 40, taxi: 40 },
      ambiguityNotes: [],
    });
    expect(out.payerMentions).toEqual([{ mention: "me", amountPaid: 80 }]);
    expect(out.participantMentions).toEqual(["me", "Neel"]);
    expect(out.exactShares).toEqual({ me: 40 });
    expect(out.ambiguityNotes).toEqual([`Ignored "taxi" — that's what the money was for, not a person.`]);
  });

  it("leaves a clean draft untouched", () => {
    const draft = { payerMentions: [{ mention: "me", amountPaid: 1 }], participantMentions: ["me", "Rahul"], ambiguityNotes: [] };
    expect(dropNonPersonMentions(draft)).toMatchObject(draft);
    expect(dropNonPersonMentions(draft).ambiguityNotes).toEqual([]);
  });
});

describe("no provider calls in the shared package", () => {
  it("contains no network code, provider URLs or API-key env reads", () => {
    const fs = require("fs") as typeof import("fs");
    const path = require("path") as typeof import("path");
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (p.endsWith(".ts")) files.push(p);
      }
    };
    walk(path.join(__dirname, "../src"));
    const offenders = files.filter((f) =>
      /\bfetch\(|https?:\/\/api\.|googleapis\.com|process\.env\.[A-Z_]*(KEY|TOKEN)/.test(fs.readFileSync(f, "utf8"))
    );
    expect(offenders).toEqual([]);
  });
});
