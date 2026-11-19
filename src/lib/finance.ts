export type Frequency = "once" | "weekly" | "biweekly" | "monthly";
export type Kind = "income" | "expense";
export type PaymentMethod = "pix" | "cash" | "card";

export interface Entry {
  id: string;
  kind: Kind;
  name: string;
  amount: number;
  date: string; // YYYY-MM-DD, first occurrence or card purchase date
  frequency: Frequency;
  endDate?: string | undefined; // last payment date (inclusive)
  overrides?: Record<string, number>; // occurrence date -> amount for that date
  savings?: SavingsGoal; // set when this entry is a savings plan
  paymentMethod?: PaymentMethod; // legacy entries default to Pix
  cardId?: string; // required when paymentMethod is "card"
  installments?: number; // number of monthly card bills; defaults to 1
  advances?: Record<string, InstallmentAdvance>; // installment number -> early payment
}

export interface InstallmentAdvance {
  date: string; // day the installment was paid early
  discount: number; // reais taken off that installment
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

export interface SavingsGoal {
  target: number;
  deadline: string; // YYYY-MM-DD, the date you need the money by
  alreadySaved?: number; // money put aside before the plan started
}

export interface SavingsProgress {
  entryId: string;
  name: string;
  frequency: Frequency;
  perPayment: number;
  target: number;
  deadline: string;
  lastDate: string;
  saved: number; // payments already due up to `today`
  left: number;
  paidCount: number;
  totalPayments: number;
  remainingPayments: number;
  nextDate: string | undefined;
  percent: number;
  done: boolean;
  missed: boolean; // deadline reached without the goal
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Progress of a savings plan entry as of `today`. Returns null for non-plan entries. */
export function savingsProgress(entry: Entry, today: string): SavingsProgress | null {
  if (entry.kind !== "expense" || entry.frequency === "once" || !today) return null;
  const isPlan = !!entry.savings || entry.name.startsWith("Savings: ");
  if (!isPlan) return null;
  const all = occurrences(entry, entry.date, "9999-12-31");
  if (!all.length) return null;
  const scheduled = round2(all.reduce((s, o) => s + o.amount, 0));
  // Plans saved before goals were stored fall back to their scheduled total.
  const target = entry.savings?.target ?? scheduled;
  if (target <= 0) return null;
  const paid = all.filter((o) => o.date <= today);
  const saved = round2((entry.savings?.alreadySaved ?? 0) + paid.reduce((s, o) => s + o.amount, 0));
  const deadline = entry.savings?.deadline ?? entry.endDate ?? all[all.length - 1]!.date;
  const done = saved >= target - 0.005;
  return {
    entryId: entry.id,
    name: entry.name,
    frequency: entry.frequency,
    perPayment: entry.amount,
    target,
    deadline,
    lastDate: all[all.length - 1]!.date,
    saved,
    left: round2(Math.max(0, target - saved)),
    paidCount: paid.length,
    totalPayments: all.length,
    remainingPayments: all.length - paid.length,
    nextDate: all.find((o) => o.date > today)?.date,
    percent: Math.min(100, round2((saved / target) * 100)),
    done,
    missed: !done && deadline <= today,
  };
}

export type DurationUnit = "days" | "weeks" | "months";

/** Target date for saving over `count` days/weeks/months starting on `start`. */
export function deadlineFromDuration(start: string, count: number, unit: DurationUnit) {
  const s = fromISO(start);
  const n = Math.max(1, Math.floor(count));
  if (unit === "months") return toISO(addMonthsSameDay(s, n));
  return toISO(new Date(s.getFullYear(), s.getMonth(), s.getDate() + n * (unit === "weeks" ? 7 : 1)));
}

export const isSavingsEntry = (e: Entry) => e.kind === "expense" && (!!e.savings || e.name.startsWith("Savings: "));
