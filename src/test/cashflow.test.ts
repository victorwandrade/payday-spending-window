import { describe, expect, it } from "vitest";
import { cashFlow, type CreditCard } from "@/lib/cards";
import { deadlineFromDuration, type Entry } from "@/lib/finance";

const card: CreditCard = { id: "nu", nickname: "Nubank", closingDay: 10, dueDay: 17 };

describe("cash flow", () => {
  it("3000 income minus 2000 card bill minus 233.34 savings leaves 766.66", () => {
    const entries: Entry[] = [
      { id: "i", kind: "income", name: "Salary", amount: 3000, date: "2026-11-06", frequency: "once" },
      { id: "c", kind: "expense", name: "Sofa", amount: 2000, date: "2026-11-05", frequency: "once", paymentMethod: "card", cardId: "nu" },
      { id: "s", kind: "expense", name: "Savings: Trip", amount: 233.34, date: "2026-11-20", frequency: "once", paymentMethod: "pix", savings: { target: 3500, deadline: "2027-05-21" } },
    ];
    const f = cashFlow(entries, [card], "2026-11-01", "2026-11-30");
    expect([f.income, f.costs, f.savings, f.left]).toEqual([3000, 2000, 233.34, 766.66]);
  });
  it("6 months from Nov 12 2026 ends May 12 2027", () => {
    expect(deadlineFromDuration("2026-11-12", 6, "months")).toBe("2027-05-12");
  });
  it("10 weeks from Nov 12 2026 ends Jan 21 2027", () => {
    expect(deadlineFromDuration("2026-11-12", 10, "weeks")).toBe("2027-01-21");
  });
  it("90 days from Nov 12 2026 ends Feb 10 2027", () => {
    expect(deadlineFromDuration("2026-11-12", 90, "days")).toBe("2027-02-10");
  });
});

import { savingsProgress as sp } from "@/lib/finance";
describe("money already saved", () => {
  it("R$ 500 already saved counts toward a R$ 3500 goal", () => {
    const p = sp({ id: "s", kind: "expense", name: "Savings: Trip", amount: 200, date: "2026-12-01", frequency: "monthly", endDate: "2027-12-01", savings: { target: 3500, deadline: "2027-12-01", alreadySaved: 500 } }, "2026-11-20");
    expect(p?.saved).toBe(500);
    expect(p?.left).toBe(3000);
  });
});
