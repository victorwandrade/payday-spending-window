import { describe, expect, it } from "vitest";
import { summarize, occurrences, savingsOptions, savingsProgress, type Entry } from "@/lib/finance";

describe("finance", () => {
  it("3000 income on 11/06 minus 2000 card on 11/18 leaves 1000", () => {
    const entries: Entry[] = [
      { id: "1", kind: "income", name: "Salary", amount: 3000, date: "2026-11-06", frequency: "once" },
      { id: "2", kind: "expense", name: "Credit card", amount: 2000, date: "2026-11-18", frequency: "monthly" },
    ];
    expect(summarize(entries, "2026-11-01", "2026-11-30").left).toBe(1000);
  });
  it("monthly expense keeps same day and uses per-month override", () => {
    const e: Entry = { id: "x", kind: "expense", name: "Card", amount: 2000, date: "2026-11-18", frequency: "monthly", overrides: { "2026-12-18": 2500 } };
    const o = occurrences(e, "2026-11-01", "2027-01-31");
    expect(o.map((x) => [x.date, x.amount])).toEqual([["2026-11-18", 2000], ["2026-12-18", 2500], ["2027-01-18", 2000]]);
  });
  it("biweekly income repeats every 14 days", () => {
    const e: Entry = { id: "s", kind: "income", name: "S", amount: 1500, date: "2026-11-06", frequency: "biweekly" };
    expect(occurrences(e, "2026-11-01", "2026-11-30").map((x) => x.date)).toEqual(["2026-11-06", "2026-11-20"]);
  });
  it("stops after the last payment date", () => {
    const e: Entry = { id: "e", kind: "expense", name: "Loan", amount: 500, date: "2026-11-18", frequency: "monthly", endDate: "2027-01-18" };
    expect(occurrences(e, "2026-11-01", "2027-06-30").map((x) => x.date)).toEqual(["2026-11-18", "2026-12-18", "2027-01-18"]);
  });
  it("3500 by May 21 2027 starting Nov 6 2026 biweekly = 15 payments of 233.34", () => {
    const bi = savingsOptions(3500, "2026-11-06", "2027-05-21").find((o) => o.frequency === "biweekly")!;
    expect([bi.payments, bi.amount, bi.lastDate]).toEqual([15, 233.34, "2027-05-21"]);
  });
});
