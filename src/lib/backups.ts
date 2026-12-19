import { z } from "zod";
import { parseReais, migrateStoredMoney } from "@/lib/money";

export const BACKUP_KEYS = ["saldo-cost-entries", "saldo-credit-cards", "saldo-entries", "saldo-salary", "saldo-card-savings", "saldo-card-billing", "saldo-weekly-plans", "saldo-card-funding-plans"] as const;
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s => {
  const [y = 0, m = 0, d = 0] = s.split("-").map(Number);
  const v = new Date(y, m - 1, d);
  return v.getFullYear() === y && v.getMonth() === m - 1 && v.getDate() === d;
});
const id = z.string().min(1).refine(s => !["__proto__", "constructor", "prototype"].includes(s));
const amount = z.number().finite().nonnegative().refine(n => Number.isSafeInteger(Math.round(n * 100)));
const frequency = z.enum(["once", "weekly", "biweekly", "monthly"]);
const entry = z.object({
  id, kind: z.enum(["income", "expense"]), name: z.string(), amount, date, frequency,
  endDate: date.optional(), paymentMethod: z.enum(["pix", "cash", "card"]).optional(), cardId: id.optional(),
  installments: z.number().int().min(1).max(1000).optional(), overrides: z.record(date, amount).optional(),
  savings: z.object({ target: amount, deadline: date, alreadySaved: amount.optional() }).passthrough().optional(),
  advances: z.record(z.string().regex(/^\d+$/), z.object({ date, discount: amount }).passthrough()).optional(),
}).passthrough().refine(e => !e.endDate || e.endDate >= e.date);
const entries = z.array(entry).refine(list => new Set(list.map(e => e.id)).size === list.length);
const cards = z.array(z.object({ id, nickname: z.string(), closingDay: z.number().int().min(1).max(31), dueDay: z.number().int().min(1).max(31) }).passthrough()).refine(list => new Set(list.map(c => c.id)).size === list.length);
const reserves = z.record(id, amount);
const paid = z.record(id, z.record(date, z.object({ total: amount, savedUsed: amount }).passthrough()));
const moneyText = z.string().refine(s => !s.trim() || parseReais(migrateStoredMoney(s)) !== null);
const schemas: Record<string, z.ZodTypeAny> = {
  "saldo-cost-entries": entries, "saldo-entries": entries, "saldo-credit-cards": cards,
  "saldo-card-savings": reserves, "saldo-card-billing": z.object({ saved: reserves, paid }).passthrough(),
  "saldo-weekly-plans": z.record(date, z.object({ income: moneyText, spending: moneyText }).passthrough()),
  "saldo-card-funding-plans": z.record(id, z.object({ due: date, start: date, deadline: date, frequency: z.enum(["weekly", "biweekly"]) }).passthrough()),
};
const envelope = z.object({ format: z.literal("saldo-local-backup"), version: z.literal(1), appVersion: z.string(), createdAt: z.string().datetime(), data: z.record(z.enum(BACKUP_KEYS), z.string().nullable()) }).strict();
export type LocalBackup = z.infer<typeof envelope>;
export type LocalStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Validate the entire backup before any stored data is touched. */
export function parseBackup(text: string): LocalBackup {
  if (text.length > 10 * 1024 * 1024) throw new Error("Backup is too large (maximum 10 MB).");
  const backup = envelope.parse(JSON.parse(text));
  for (const key of BACKUP_KEYS) {
    if (!(key in backup.data)) throw new Error("Backup is incomplete.");
    const raw = backup.data[key];
    if (raw == null) continue;
    if (key === "saldo-salary") { moneyText.parse(raw); continue; }
    schemas[key]!.parse(JSON.parse(raw));
  }
  const costs = JSON.parse(backup.data["saldo-cost-entries"] ?? backup.data["saldo-entries"] ?? "[]") as z.infer<typeof entry>[];
  const cardList = JSON.parse(backup.data["saldo-credit-cards"] ?? "[]") as { id: string }[];
  const ids = new Set(cardList.map(c => c.id));
  if (costs.some(e => e.paymentMethod === "card" && (!e.cardId || !ids.has(e.cardId)))) throw new Error("Backup contains an expense with a missing card.");
  return backup;
}
export function createBackup(storage: LocalStore): LocalBackup {
  const data = Object.fromEntries(BACKUP_KEYS.map(key => [key, storage.getItem(key)]));
  return parseBackup(JSON.stringify({ format: "saldo-local-backup", version: 1, appVersion: "1.11", createdAt: new Date().toISOString(), data }));
}
/** Replace only Saldo's keys. Roll back every key if storage fails mid-import. */
export function restoreBackup(storage: LocalStore, backup: LocalBackup) {
  const checked = parseBackup(JSON.stringify(backup));
  const previous = BACKUP_KEYS.map(key => [key, storage.getItem(key)] as const);
  try {
    for (const key of BACKUP_KEYS) {
      const value = checked.data[key];
      if (value == null) storage.removeItem(key); else storage.setItem(key, value);
    }
  } catch (error) {
    for (const [key, value] of previous) { if (value === null) storage.removeItem(key); else storage.setItem(key, value); }
    throw error;
  }
}
