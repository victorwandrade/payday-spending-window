export type Frequency = "once" | "weekly" | "biweekly" | "monthly";
export type Kind = "income" | "expense";

export interface Entry {
  id: string;
  kind: Kind;
  name: string;
  amount: number;
  date: string; // YYYY-MM-DD, first occurrence
  frequency: Frequency;
  endDate?: string | undefined; // last payment date (inclusive)
  overrides?: Record<string, number>; // occurrence date -> amount for that date
}

export interface Occurrence {
  entryId: string;
  kind: Kind;
  name: string;
  date: string;
  amount: number;
}

const pad = (n: number) => String(n).padStart(2, "0");
export const toISO = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromISO = (s: string) => {
  const [y = 1970, m = 1, d = 1] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};

function addMonthsSameDay(start: Date, months: number) {
  const day = start.getDate();
  const target = new Date(start.getFullYear(), start.getMonth() + months, 1);
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(day, last));
  return target;
}

export function occurrences(entry: Entry, from: string, to: string): Occurrence[] {
  const start = fromISO(entry.date);
  const out: Occurrence[] = [];
  for (let i = 0; i < 1000; i++) {
    let d: Date;
    if (entry.frequency === "once") {
      if (i > 0) break;
      d = start;
    } else if (entry.frequency === "monthly") d = addMonthsSameDay(start, i);
    else {
      const step = entry.frequency === "weekly" ? 7 : 14;
      d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i * step);
    }
    const iso = toISO(d);
    if (iso > to || (entry.endDate && iso > entry.endDate)) break;
    if (iso >= from) {
      out.push({
        entryId: entry.id,
        kind: entry.kind,
        name: entry.name,
        date: iso,
        amount: entry.overrides?.[iso] ?? entry.amount,
      });
    }
  }
  return out;
}

export function periodRange(today: string, period: Exclude<Frequency, "once">) {
  const t = fromISO(today);
  const days = period === "weekly" ? 6 : period === "biweekly" ? 13 : -1;
  const end = days >= 0 ? new Date(t.getFullYear(), t.getMonth(), t.getDate() + days) : new Date(t.getFullYear(), t.getMonth() + 1, t.getDate() - 1);
  return { from: today, to: toISO(end) };
}

export function summarize(entries: Entry[], from: string, to: string) {
  const occ = entries.flatMap((e) => occurrences(e, from, to)).sort((a, b) => a.date.localeCompare(b.date) || (a.kind === "income" ? -1 : 1));
  let balance = 0;
  const timeline = occ.map((o) => {
    balance += o.kind === "income" ? o.amount : -o.amount;
    return { ...o, balance };
  });
  const income = occ.filter((o) => o.kind === "income").reduce((s, o) => s + o.amount, 0);
  const expense = occ.filter((o) => o.kind === "expense").reduce((s, o) => s + o.amount, 0);
  return { income, expense, left: income - expense, timeline };
}

export const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export interface SavingsOption {
  frequency: Exclude<Frequency, "once">;
  payments: number;
  amount: number;
  lastDate: string;
}

/** How much to put aside per payment to reach `target` by `deadline`, starting on `start`. */
export function savingsOptions(target: number, start: string, deadline: string): SavingsOption[] {
  return (["weekly", "biweekly", "monthly"] as const).flatMap((frequency) => {
    const occ = occurrences({ id: "", kind: "expense", name: "", amount: 0, date: start, frequency }, start, deadline);
    if (!occ.length || target <= 0) return [];
    return [{ frequency, payments: occ.length, amount: Math.ceil((target / occ.length) * 100) / 100, lastDate: occ[occ.length - 1]!.date }];
  });
}
