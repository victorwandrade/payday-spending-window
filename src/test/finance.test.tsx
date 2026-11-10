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

  const wedding: Entry = { id: "w", kind: "expense", name: "Savings: Wedding trip", amount: 233.34, date: "2026-11-06", frequency: "biweekly", endDate: "2027-05-21", savings: { target: 3500, deadline: "2027-05-21" } };

  it("wedding plan on Dec 18 2026 has 4 payments in, 2566.64 left", () => {
    const p = savingsProgress(wedding, "2026-12-18")!;
    expect([p.saved, p.left, p.paidCount, p.remainingPayments, p.nextDate, p.percent]).toEqual([933.36, 2566.64, 4, 11, "2027-01-01", 26.67]);
  });
  it("nothing is saved before the first payment", () => {
    const p = savingsProgress(wedding, "2026-11-01")!;
    expect([p.saved, p.left, p.nextDate, p.done, p.missed]).toEqual([0, 3500, "2026-11-06", false, false]);
  });
  it("goal is reached once the last payment is due", () => {
    const p = savingsProgress(wedding, "2027-05-21")!;
    expect([p.saved, p.left, p.paidCount, p.done, p.missed, p.nextDate]).toEqual([3500.1, 0, 15, true, false, undefined]);
  });
  it("cutting payments short shows a shortfall past the deadline", () => {
    const cut: Entry = { ...wedding, overrides: { "2026-11-06": 100, "2026-11-20": 100, "2026-12-04": 100, "2026-12-18": 100, "2027-01-01": 100 } };
    const p = savingsProgress(cut, "2027-05-21")!;
    expect([p.saved, p.left, p.done, p.missed]).toEqual([2833.4, 666.6, false, true]);
  });
  it("older plans without a stored goal fall back to their scheduled total", () => {
    const { savings: _unused, ...legacy } = wedding;
    const p = savingsProgress(legacy, "2026-12-18")!;
    expect([p.target, p.saved, p.left]).toEqual([3500.1, 933.36, 2566.74]);
  });
  it("plain expenses are not savings plans", () => {
    expect(savingsProgress({ id: "c", kind: "expense", name: "Credit card", amount: 2000, date: "2026-11-18", frequency: "monthly" }, "2026-12-18")).toBeNull();
  });
});
