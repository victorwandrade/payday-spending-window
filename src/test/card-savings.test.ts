import { describe, expect, it } from "vitest";
import { nextStatementDue, payStatement, paymentSchedule, statementFunding, statementSavings, unpaidPayments, type CreditCard } from "@/lib/cards";
import type { Entry } from "@/lib/finance";

const card: CreditCard = { id: "nu", nickname: "Nubank", closingDay: 20, dueDay: 28 };
const e: Entry = { id: "a", kind: "expense", name: "Rent", amount: 2000, date: "2026-11-01", frequency: "monthly", paymentMethod: "card", cardId: "nu" };

describe("credit card savings", () => {
  it("shows reserves above the current statement", () => {
    const plan = statementFunding(2000, 2500, "2026-12-21", "2027-01-11");
    expect(plan).toEqual({ remaining: 0, excess: 500, options: [] });
  });
  it("saves 3482.15 over four Mondays from Dec 21 through Jan 11", () => {
    const plan = statementFunding(3482.15, 0, "2026-12-21", "2027-01-11");
    expect(plan.options.map((option) => [option.frequency, option.payments, option.amount])).toEqual([["weekly", 4, 870.54], ["biweekly", 2, 1741.08]]);
  });
  it("subtracts saved money before calculating contributions", () => {
    const plan = statementFunding(3482.15, 1900, "2026-12-21", "2027-01-11");
    expect(plan.remaining).toBe(1582.15);
    expect(plan.options[0]?.amount).toBe(395.54);
  });
  it("does not offer a plan when the deadline precedes the start", () => {
    expect(statementFunding(2000, 0, "2027-01-11", "2026-12-21").options).toEqual([]);
  });
  it("paid card bills leave upcoming payments but remain in spending history and do not hide Pix costs", () => {
    const pix: Entry = { ...e, id: "pix", paymentMethod: "pix", date: "2026-11-28", frequency: "once", amount: 100 };
    const history = paymentSchedule([e, pix], [card], "2026-11-01", "2026-12-31");
    const upcoming = unpaidPayments(history, { nu: { "2026-11-28": { total: 2000, savedUsed: 1900 } } });
    expect(upcoming.map((p) => [p.date, p.method, p.amount])).toEqual([["2026-11-28", "pix", 100], ["2026-12-28", "card", 2000]]);
    expect(history).toHaveLength(3);
  });
  it("marking the current statement paid focuses on next month", () => {
    expect(nextStatementDue(card, "2026-11-22", ["2026-11-28"])).toBe("2026-12-28");
    expect(statementSavings([e], card, "2026-11-22", 0, 2, ["2026-11-28"]).map((s) => [s.due, s.total, s.left])).toEqual([["2026-12-28", 2000, 2000], ["2027-01-28", 2000, 2000]]);
  });
  it("a statement paid yesterday does not hide next month's bill", () => {
    expect(nextStatementDue(card, "2026-11-29", ["2026-11-28"])).toBe("2026-12-28");
  });
  it("paid statements consume reserved money once and retain overflow", () => {
    expect(payStatement([e], card, "2026-11-28", 2500)).toEqual({ payment: { total: 2000, savedUsed: 2000 }, remainingSaved: 500 });
    expect(payStatement([e], card, "2026-11-28", 1900).remainingSaved).toBe(0);
  });
  it("future statements already paid are also excluded without losing the projection length", () => {
    const list = statementSavings([e], card, "2026-11-22", 0, 12, ["2026-11-28", "2027-01-28"]);
    expect(list).toHaveLength(12);
    expect(list.slice(0, 2).map((s) => s.due)).toEqual(["2026-12-28", "2027-02-28"]);
  });
  it("next statement of 2000 with 1900 saved leaves 100 to save", () => {
    const [next] = statementSavings([e], card, "2026-11-22", 1900);
    expect([next?.due, next?.total, next?.left]).toEqual(["2026-11-28", 2000, 100]);
  });
  it("savings beyond the next bill roll into the following one", () => {
    const s = statementSavings([e], card, "2026-11-22", 2500, 2);
    expect(s.map((x) => x.left)).toEqual([0, 1500]);
  });
});
