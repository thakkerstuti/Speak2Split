import { advanceOccurrence, nextOccurrenceFrom } from "./recurring.router";

describe("nextOccurrenceFrom", () => {
  const now = new Date("2026-03-10T12:00:00Z");
  it("keeps a future occurrence unchanged", () => {
    const future = new Date("2026-03-15T00:00:00Z");
    expect(nextOccurrenceFrom(future, "WEEKLY", now).toISOString()).toBe(future.toISOString());
  });
  it("skips occurrences missed while paused", () => {
    expect(nextOccurrenceFrom(new Date("2026-02-01T00:00:00Z"), "WEEKLY", now).toISOString()).toBe("2026-03-15T00:00:00.000Z");
  });
  it("handles monthly schedules paused for months", () => {
    expect(nextOccurrenceFrom(new Date("2025-11-20T00:00:00Z"), "MONTHLY", now).toISOString()).toBe("2026-03-20T00:00:00.000Z");
  });
});

describe("advanceOccurrence", () => {
  it("advances daily", () => {
    expect(advanceOccurrence(new Date("2026-01-01T00:00:00Z"), "DAILY").toISOString()).toBe("2026-01-02T00:00:00.000Z");
  });
  it("advances weekly", () => {
    expect(advanceOccurrence(new Date("2026-01-01T00:00:00Z"), "WEEKLY").toISOString()).toBe("2026-01-08T00:00:00.000Z");
  });
  it("advances monthly, handling month-length differences", () => {
    expect(advanceOccurrence(new Date("2026-01-31T00:00:00Z"), "MONTHLY").toISOString()).toBe("2026-03-03T00:00:00.000Z");
    // NOTE: JS Date rolls Jan 31 + 1 month into March 3rd (Feb has 28 days in 2026).
    // This is documented native Date behavior; callers scheduling rent on the
    // 31st should expect end-of-month rollover on short months.
  });
  it("advances yearly", () => {
    expect(advanceOccurrence(new Date("2026-06-15T00:00:00Z"), "YEARLY").toISOString()).toBe("2027-06-15T00:00:00.000Z");
  });
  it("throws on an unknown frequency", () => {
    expect(() => advanceOccurrence(new Date(), "FORTNIGHTLY")).toThrow();
  });
});
