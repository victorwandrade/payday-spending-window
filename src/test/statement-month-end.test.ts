import { describe, expect, it } from "vitest";
import { billForPurchase, cardCharges, nextStatementDue, payStatement, statementSavings, type CreditCard } from "@/lib/cards";
import type { Entry } from "@/lib/finance";

const card: CreditCard = { id: "end", nickname: "Month end", closingDay: 20, dueDay: 31 };
const entry: Entry = { id: "laptop", kind: "expense", name: "Laptop", amount: 300, date: "2026-04-05", frequency: "once", paymentMethod: "card", cardId: card.id, installments: 3 };

describe("month-end statements", () => {
  it("restores the 31st after an installment starts in a 30-day month", () => {
    expect(cardCharges(entry, card, "2026-04-01", "2026-07-31").map(c => [c.dueDate, c.amount])).toEqual([
      ["2026-04-30", 100], ["2026-05-31", 100], ["2026-06-30", 100],
    ]);
    expect(statementSavings([entry], card, "2026-04-01", 0, 3).map(s => [s.due, s.total])).toEqual([
      ["2026-04-30", 100], ["2026-05-31", 100], ["2026-06-30", 100],
    ]);
  });
  it.each([2026, 2028])("restores the configured due day after February in %i", year => {
    const feb = `${year}-02-${year === 2028 ? "29" : "28"}`;
    const e = { ...entry, date: `${year}-02-05` };
    expect(cardCharges(e, card, `${year}-01-01`, `${year}-12-31`).map(c => c.dueDate)).toEqual([feb, `${year}-03-31`, `${year}-04-30`]);
    expect(statementSavings([e], card, `${year}-02-01`, 0, 3).map(s => s.total)).toEqual([100, 100, 100]);
  });
  it.each([29, 30, 31])("does not skip a month with closing day %i", closingDay => {
    const c = { ...card, closingDay, dueDay: 10 };
    expect(nextStatementDue(c, "2026-02-15")).toBe("2026-03-10");
    expect(nextStatementDue(c, "2026-04-15")).toBe("2026-05-10");
  });
  it("handles closing day 1 without skipping the bill", () => {
    expect(nextStatementDue({ ...card, closingDay: 1, dueDay: 8 }, "2026-01-05")).toBe("2026-01-08");
  });
  it("keeps closing-day purchases in the following cycle at month end", () => {
    const c = { ...card, closingDay: 31, dueDay: 10 };
    expect(billForPurchase(c, "2026-02-27").dueDate).toBe("2026-03-10");
    expect(billForPurchase(c, "2026-02-28").dueDate).toBe("2026-04-10");
    expect(billForPurchase(c, "2028-02-29").dueDate).toBe("2028-04-10");
    expect(billForPurchase(c, "2026-12-31").dueDate).toBe("2027-02-10");
  });
  it("uses the correct installment when paying, then advances to the 31st", () => {
    expect(payStatement([entry], card, "2026-05-31", 150)).toEqual({ payment: { total: 100, savedUsed: 100 }, remainingSaved: 50 });
    expect(nextStatementDue(card, "2026-04-30", ["2026-04-30"])).toBe("2026-05-31");
    expect(statementSavings([entry], card, "2026-04-30", 50, 2, ["2026-04-30"]).map(s => [s.due, s.total, s.left])).toEqual([
      ["2026-05-31", 100, 50], ["2026-06-30", 100, 100],
    ]);
  });
  it("keeps the year rollover and paid future bills in order", () => {
    expect(nextStatementDue(card, "2026-12-31", ["2026-12-31", "2027-01-31"])).toBe("2027-02-28");
    const e = { ...entry, date: "2026-12-05" };
    expect(cardCharges(e, card, "2026-12-01", "2027-03-31").map(c => c.dueDate)).toEqual(["2026-12-31", "2027-01-31", "2027-02-28"]);
  });
  it("projects one correctly dated bill in every month for all supported days", () => {
    for (let dueDay = 1; dueDay <= 31; dueDay++) {
      const c = { ...card, dueDay };
      const e = { ...entry, date: "2026-01-01", amount: 1200, installments: 12 };
      const charges = cardCharges(e, c, "2026-01-01", "2027-12-31");
      const statements = statementSavings([e], c, charges[0]!.dueDate, 0, 12);
      expect(statements.map(s => s.total)).toEqual(Array(12).fill(100));
      expect(statements.map(s => s.due)).toEqual(charges.map(c => c.dueDate));
    }
  });
});
