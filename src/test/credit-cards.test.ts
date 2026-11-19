import { describe, expect, it } from "vitest";
import { billForPurchase, cardCharges, monthlyEquivalent, paymentSchedule, type CreditCard } from "@/lib/cards";
import type { Entry } from "@/lib/finance";

const card: CreditCard = { id: "nubank", nickname: "Nubank", closingDay: 20, dueDay: 28 };

function purchase(overrides: Partial<Entry> = {}): Entry {
  return {
    id: "purchase",
    kind: "expense",
    name: "Headphones",
    amount: 1000,
    date: "2026-11-18",
    frequency: "once",
    paymentMethod: "card",
    cardId: card.id,
    ...overrides,
  };
}

describe("credit card billing", () => {
  it("a purchase before closing day enters that month's bill", () => {
    expect(billForPurchase(card, "2026-11-19")).toEqual({ closingDate: "2026-11-20", dueDate: "2026-11-28" });
  });

  it("a purchase on closing day moves to the next month's bill", () => {
    expect(billForPurchase(card, "2026-11-20")).toEqual({ closingDate: "2026-12-20", dueDate: "2026-12-28" });
  });

  it("a purchase after closing day moves to the next bill", () => {
    expect(billForPurchase(card, "2026-11-21")).toEqual({ closingDate: "2026-12-20", dueDate: "2026-12-28" });
  });

  it("a due day before the closing day falls in the following month", () => {
    const earlyDue: CreditCard = { ...card, closingDay: 25, dueDay: 10 };
    expect(billForPurchase(earlyDue, "2026-11-20").dueDate).toBe("2026-12-10");
  });

  it("three installments preserve the exact total and use consecutive due months", () => {
    const charges = cardCharges(purchase({ installments: 3 }), card, "2026-11-01", "2027-01-31");
    expect(charges.map((charge) => [charge.dueDate, charge.amount])).toEqual([
      ["2026-11-28", 333.34],
      ["2026-12-28", 333.33],
      ["2027-01-28", 333.33],
    ]);
    expect(charges.reduce((sum, charge) => sum + charge.amount, 0)).toBeCloseTo(1000, 2);
  });

  it("a monthly card cost appears on the same purchase day each month", () => {
    const recurring = purchase({ name: "Streaming", amount: 55.9, frequency: "monthly" });
    const charges = cardCharges(recurring, card, "2026-11-01", "2027-01-31");
    expect(charges.map((charge) => [charge.purchaseDate, charge.dueDate, charge.amount])).toEqual([
      ["2026-11-18", "2026-11-28", 55.9],
      ["2026-12-18", "2026-12-28", 55.9],
      ["2027-01-18", "2027-01-28", 55.9],
    ]);
  });

  it("Pix and cash use their payment date instead of a card bill date", () => {
    const { cardId: _cardId, ...withoutCard } = purchase({ amount: 80 });
    const pix: Entry = { ...withoutCard, paymentMethod: "pix" };
    const schedule = paymentSchedule([pix], [card], "2026-11-01", "2026-11-30");
    expect(schedule.map((payment) => [payment.date, payment.method, payment.amount])).toEqual([["2026-11-18", "pix", 80]]);
  });

  it("weekly recurring cost is normalized to an average monthly amount", () => {
    expect(monthlyEquivalent(purchase({ amount: 100, frequency: "weekly" }))).toBe(433.33);
  });
});

describe("advancing installments", () => {
  it("advancing installment 3 of 3 on Dec 1 with R$ 30 discount bills 303.33 on Dec 28", () => {
    const e = purchase({ installments: 3, advances: { "3": { date: "2026-12-01", discount: 30 } } });
    const charges = cardCharges(e, card, "2026-11-01", "2027-02-28");
    expect(charges.map((c) => [c.installment, c.dueDate, c.amount])).toEqual([[1, "2026-11-28", 333.34], [2, "2026-12-28", 333.33], [3, "2026-12-28", 303.33]]);
  });
  it("next statement on Nov 22 (after closing day 20) is the one due Nov 28", async () => {
    const { nextStatementDue } = await import("@/lib/cards");
    expect(nextStatementDue(card, "2026-11-22")).toBe("2026-11-28");
    expect(nextStatementDue(card, "2026-11-29")).toBe("2026-12-28");
  });
});

describe("advancing several installments", () => {
  it("advancing 2 of 3 for R$ 600 takes installments 3 and 2 with R$ 66.66 off in total", async () => {
    const { advanceLatest } = await import("@/lib/cards");
    const adv = advanceLatest(purchase({ installments: 3 }), card, "2026-11-22", 2, 600);
    expect(Object.keys(adv).sort()).toEqual(["2", "3"]);
    const charges = cardCharges(purchase({ installments: 3, advances: adv }), card, "2026-11-01", "2027-02-28");
    expect(charges.filter((c) => c.advanced).reduce((s, c) => s + c.amount, 0)).toBeCloseTo(600, 2);
  });
});
