import { describe, expect, it } from "vitest";
import { parseReais, formatReaisInput, migrateStoredMoney } from "@/lib/money";
import { applyEdit } from "@/components/CostList";
import type { Entry } from "@/lib/finance";

describe("Brazilian reais throughout the app", () => {
  it.each([["1.000",1000],["1.000,50",1000.5],["1000,50",1000.5],["0,01",0.01],["1.234.567,89",1234567.89],["0",0],[" 100,5 ",100.5]])("reads %s as %s", (text, amount) => expect(parseReais(String(text))).toBe(amount));
  it.each(["", "-10", "1.00", "1500.50", "1,000.50", "1,234", "12junk", "1..000", "NaN", "1,", "Infinity"])('rejects invalid input %s instead of saving a partial value', text => expect(parseReais(text)).toBeNull());
  it("keeps cents and thousands through repeated cost edits", () => {
    let entry: Entry = { id:"cost", name:"Cost",kind:"expense",amount:1000.5,date:"2026-12-19",frequency:"monthly" };
    for (let i=0;i<5;i++) entry=applyEdit(entry,{amount:parseReais(formatReaisInput(entry.amount))!});
    expect(entry.amount).toBe(1000.5);
    expect(applyEdit(entry,{amount:parseReais("1.000")!}).amount).toBe(1000);
  });
  it("converts only old persisted decimal text without reinterpreting new input", () => {
    expect(migrateStoredMoney("1500.50")).toBe("1.500,50");
    expect(migrateStoredMoney("1.000")).toBe("1.000");
    expect(parseReais("1500.50")).toBeNull();
  });
});
