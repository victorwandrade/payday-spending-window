import { describe, expect, it } from "vitest";
import { applyEdit } from "@/components/CostList";
import type { Entry } from "@/lib/finance";

const base: Entry = { id: "1", kind: "expense", name: "Gym", amount: 100, date: "2026-11-05", frequency: "monthly", paymentMethod: "card", cardId: "c", overrides: { "2026-12-05": 120 } };

describe("editing a cost", () => {
  it("keeps per-date changes when only the name changes", () => {
    expect(applyEdit(base, { name: "Gym+" }).overrides).toEqual({ "2026-12-05": 120 });
  });
  it("switching to Pix removes card details", () => {
    const e = applyEdit(base, { paymentMethod: "pix" });
    expect(e.cardId).toBeUndefined();
  });
  it("making it one-time removes the end date", () => {
    expect(applyEdit({ ...base, endDate: "2027-01-01" }, { frequency: "once" }).endDate).toBeUndefined();
  });
});
