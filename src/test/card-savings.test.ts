import { describe, expect, it } from "vitest";
import { statementSavings, type CreditCard } from "@/lib/cards";
import type { Entry } from "@/lib/finance";

const card: CreditCard = { id: "nu", nickname: "Nubank", closingDay: 20, dueDay: 28 };
const e: Entry = { id: "a", kind: "expense", name: "Rent", amount: 2000, date: "2026-11-01", frequency: "monthly", paymentMethod: "card", cardId: "nu" };

describe("credit card savings", () => {
  it("next statement of 2000 with 1900 saved leaves 100 to save", () => {
    const [next] = statementSavings([e], card, "2026-11-22", 1900);
    expect([next?.due, next?.total, next?.left]).toEqual(["2026-11-28", 2000, 100]);
  });
  it("savings beyond the next bill roll into the following one", () => {
    const s = statementSavings([e], card, "2026-11-22", 2500, 2);
    expect(s.map((x) => x.left)).toEqual([0, 1500]);
  });
});
