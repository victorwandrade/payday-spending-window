import { describe, expect, it } from "vitest";
import { mondayOf, moneyInput, weeklyPlan, type CardFundingPlans } from "@/lib/weekly-plan";
import { type Entry } from "@/lib/finance";
import { type CreditCard } from "@/lib/cards";

const cards: CreditCard[] = [
  { id: "nu", nickname: "Nubank", closingDay: 5, dueDay: 11 },
  { id: "si", nickname: "Sicoob", closingDay: 5, dueDay: 11 },
];
const entries: Entry[] = [
  { id: "si-cost", kind: "expense", name: "Sicoob purchase", amount: 1000, date: "2026-12-10", frequency: "once", paymentMethod: "card", cardId: "si" },
  { id: "nu-cost", kind: "expense", name: "Nubank purchase", amount: 500, date: "2026-12-10", frequency: "once", paymentMethod: "card", cardId: "nu" },
  { id: "goal", kind: "expense", name: "Trip", amount: 100, date: "2026-12-21", frequency: "weekly", paymentMethod: "pix", savings: { target: 1000, deadline: "2027-03-01" } },
  { id: "pix", kind: "expense", name: "Internet", amount: 50, date: "2026-12-27", frequency: "once", paymentMethod: "pix" },
  { id: "next-week", kind: "expense", name: "Later", amount: 999, date: "2026-12-28", frequency: "once", paymentMethod: "pix" },
];
const saved = { si: 200, nu: 100 };
const plans: CardFundingPlans = { si: { due: "2027-01-11", start: "2026-12-21", deadline: "2027-01-11", frequency: "weekly" } };
const calculate = (income: number, spending: number, settings = plans) => weeklyPlan(entries, cards, {}, saved, settings, "2026-12-21", income, spending, "2026-12-18");

describe("Monday weekly planning", () => {
  it("groups Monday through Sunday, including a Sunday payment but not the next Monday", () => {
    expect(mondayOf("2026-12-27")).toBe("2026-12-21");
    const p = calculate(1000, 200);
    expect([p.end, p.savings, p.directCosts]).toEqual(["2026-12-27", 100, 50]);
  });
  it("income minus spending minus savings, Pix and card plans goes to Sicoob first", () => {
    const p = calculate(1000, 200);
    expect([p.budget, p.cardSavings, p.commitments]).toEqual([800, 200, 350]);
    expect(p.funding.map((f) => [f.card.nickname, f.scheduled, f.extra, f.after])).toEqual([["Sicoob", 200, 450, 150], ["Nubank", 0, 0, 400]]);
  });
  it("fills Sicoob only to its shortfall, then Nubank, leaving excess unallocated", () => {
    const p = calculate(2000, 200);
    expect(p.funding.map((f) => [f.extra, f.after])).toEqual([[600, 0], [400, 0]]);
    expect(p.unallocated).toBe(450);
  });
  it("does not change saved money while suggesting allocations", () => {
    calculate(2000, 200);
    expect(saved).toEqual({ si: 200, nu: 100 });
  });
  it("reports a shortage rather than allocating extra money when commitments exceed the budget", () => {
    const p = calculate(400, 200);
    expect(p.shortfall).toBe(150);
    expect(p.funding.map((f) => f.extra)).toEqual([0, 0]);
  });
  it("handles spending money greater than income", () => {
    const p = calculate(100, 200, {});
    expect([p.budget, p.shortfall, p.unallocated]).toEqual([-100, 250, 0]);
  });
  it("includes biweekly plans only in their scheduled weeks", () => {
    const bi: CardFundingPlans = { si: { ...plans["si"]!, frequency: "biweekly" } };
    expect(calculate(1000, 200, bi).cardSavings).toBe(400);
    expect(weeklyPlan(entries, cards, {}, saved, bi, "2026-12-28", 1000, 200, "2026-12-18").cardSavings).toBe(0);
  });
  it("does not reuse a paid statement's savings plan for the next statement", () => {
    const p = weeklyPlan(entries, cards, { si: { "2027-01-11": { total: 1000, savedUsed: 200 } } }, saved, plans, "2026-12-21", 1000, 200, "2026-12-18");
    expect(p.cardSavings).toBe(0);
    expect(p.funding.find((f) => f.card.id === "si")?.due).toBe("2027-02-11");
    expect(p.funding.find((f) => f.card.id === "si")?.extra).toBe(0);
    expect(p.funding.find((f) => f.card.id === "nu")?.extra).toBe(400);
  });
  it("fully funded cards require no scheduled or extra savings", () => {
    const p = weeklyPlan(entries, cards, {}, { si: 1500, nu: 500 }, plans, "2026-12-21", 1000, 200, "2026-12-18");
    expect(p.cardSavings).toBe(0);
    expect(p.funding.map((f) => f.extra)).toEqual([0, 0]);
  });
  it("accepts Brazilian and decimal amounts without silently accepting malformed values", () => {
    expect([moneyInput("1.500,50"), moneyInput("1500.50"), moneyInput("0")]).toEqual([1500.5, 1500.5, 0]);
    expect([moneyInput("abc"), moneyInput(""), moneyInput("-10"), moneyInput("12junk")]).toEqual([null, null, null, null]);
  });
});