import { fromISO, occurrences, savingsOptions, toISO, type Entry } from "@/lib/finance";

export interface CreditCard {
  id: string;
  nickname: string;
  closingDay: number; // day of month, 1–31
  dueDay: number; // day of month, 1–31
}

export interface CardCharge {
  entryId: string;
  name: string;
  purchaseDate: string;
  dueDate: string;
  amount: number;
  installment: number;
  installments: number;
  recurring: boolean;
  advanced?: { date: string; discount: number; original: number };
}

export interface ScheduledPayment {
  entryId: string;
  name: string;
  date: string;
  amount: number;
  method: "pix" | "cash" | "card";
  cardId?: string;
  installment?: number;
  installments?: number;
  recurring: boolean;
}

function addMonths(date: Date, months: number) {
  const day = date.getDate();
  const target = new Date(date.getFullYear(), date.getMonth() + months, 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(day, lastDay));
  return target;
}

function dateInMonth(anchor: Date, requestedDay: number) {
  const lastDay = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0).getDate();
  return new Date(anchor.getFullYear(), anchor.getMonth(), Math.min(requestedDay, lastDay));
}

/** Finds the statement and payment-due dates for a card purchase. */
export function billForPurchase(card: CreditCard, purchaseDate: string) {
  const purchase = fromISO(purchaseDate);
  let closing = dateInMonth(purchase, card.closingDay);
  if (toISO(purchase) >= toISO(closing)) closing = dateInMonth(addMonths(purchase, 1), card.closingDay);

  let due = dateInMonth(closing, card.dueDay);
  if (card.dueDay <= card.closingDay) due = dateInMonth(addMonths(closing, 1), card.dueDay);

  return { closingDate: toISO(closing), dueDate: toISO(due) };
}

function installmentAmounts(total: number, count: number) {
  const cents = Math.round(total * 100);
  const base = Math.floor(cents / count);
  const extraCents = cents - base * count;
  return Array.from({ length: count }, (_, index) => (base + (index < extraCents ? 1 : 0)) / 100);
}

/** Projects an entry's card charges into the bills due between `from` and `to`. */
export function cardCharges(entry: Entry, card: CreditCard, from: string, to: string): CardCharge[] {
  if (entry.kind !== "expense" || entry.paymentMethod !== "card" || entry.cardId !== card.id) return [];
  const count = Math.max(1, Math.floor(entry.installments ?? 1));
  const purchases = occurrences(entry, entry.date, to);
  const charges: CardCharge[] = [];

  for (const purchase of purchases) {
    const firstDue = billForPurchase(card, purchase.date).dueDate;
    const amounts = installmentAmounts(purchase.amount, count);
    for (let index = 0; index < count; index++) {
      const advance = count > 1 && entry.frequency === "once" ? entry.advances?.[String(index + 1)] : undefined;
      const dueDate = advance ? billForPurchase(card, advance.date).dueDate : toISO(addMonths(fromISO(firstDue), index));
      const amount = advance ? Math.max(0, Math.round((amounts[index]! - advance.discount) * 100) / 100) : amounts[index]!;
      if (dueDate < from || dueDate > to) continue;
      charges.push({
        ...(advance ? { advanced: { date: advance.date, discount: advance.discount, original: amounts[index]! } } : {}),
        entryId: entry.id,
        name: entry.name,
        purchaseDate: purchase.date,
        dueDate,
        amount,
        installment: index + 1,
        installments: count,
        recurring: entry.frequency !== "once",
      });
    }
  }
  return charges;
}

export function chargesForCard(entries: Entry[], card: CreditCard, from: string, to: string) {
  return entries
    .flatMap((entry) => cardCharges(entry, card, from, to))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.name.localeCompare(b.name));
}

/** Combines card bills and direct Pix/cash payments into one dated schedule. */
export function paymentSchedule(entries: Entry[], cards: CreditCard[], from: string, to: string): ScheduledPayment[] {
  const cardPayments = cards.flatMap((card) =>
    chargesForCard(entries, card, from, to).map((charge) => ({
      entryId: charge.entryId,
      name: charge.name,
      date: charge.dueDate,
      amount: charge.amount,
      method: "card" as const,
      cardId: card.id,
      installment: charge.installment,
      installments: charge.installments,
      recurring: charge.recurring,
    })),
  );

  const directPayments = entries
    .filter((entry) => entry.kind === "expense" && entry.paymentMethod !== "card")
    .flatMap((entry) => occurrences(entry, from, to).map((payment) => ({
      entryId: entry.id,
      name: entry.name,
      date: payment.date,
      amount: payment.amount,
      method: entry.paymentMethod ?? "pix",
      recurring: entry.frequency !== "once",
    })));

  return [...cardPayments, ...directPayments].sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
}

/** Normalizes recurring prices to an average monthly cost. */
export function monthlyEquivalent(entry: Entry) {
  if (entry.frequency === "once") return 0;
  const multiplier = entry.frequency === "weekly" ? 52 / 12 : entry.frequency === "biweekly" ? 26 / 12 : 1;
  return Math.round(entry.amount * multiplier * 100) / 100;
}

/** Income minus card bills, direct costs and savings for a date range. */
export function cashFlow(entries: Entry[], cards: CreditCard[], from: string, to: string) {
  const round = (n: number) => Math.round(n * 100) / 100;
  const isSaving = (id: string) => { const e = entries.find((x) => x.id === id); return !!e && (!!e.savings || e.name.startsWith("Savings: ")); };
  const income = round(entries.filter((e) => e.kind === "income").flatMap((e) => occurrences(e, from, to)).reduce((s, o) => s + o.amount, 0));
  const schedule = paymentSchedule(entries, cards, from, to);
  const savings = round(schedule.filter((p) => isSaving(p.entryId)).reduce((s, p) => s + p.amount, 0));
  const costs = round(schedule.filter((p) => !isSaving(p.entryId)).reduce((s, p) => s + p.amount, 0));
  return { income, costs, savings, left: round(income - costs - savings), schedule };
}

/** Due date of the next bill still to be paid (due on or after `today`). */
export function nextStatementDue(card: CreditCard, today: string, paidDates: string[] = []): string {
  if (paidDates.length) {
    const first = fromISO(nextStatementDue(card, today));
    for (let i = 0; i <= paidDates.length; i++) {
      const due = toISO(dateInMonth(addMonths(first, i), card.dueDay));
      if (!paidDates.includes(due)) return due;
    }
  }
  const t = fromISO(today);
  for (let k = -2; k <= 2; k++) {
    const due = billForPurchase(card, toISO(dateInMonth(addMonths(new Date(t.getFullYear(), t.getMonth(), 1), k), card.closingDay - 1 || 1))).dueDate;
    if (due >= today) return due;
  }
  return billForPurchase(card, today).dueDate;
}

/** Installments not yet billed or advanced, for offering early payment. */
export function remainingInstallments(entry: Entry, card: CreditCard, today: string) {
  if (entry.frequency !== "once" || (entry.installments ?? 1) < 2) return [];
  return cardCharges(entry, card, "0000-01-01", "9999-12-31").filter((c) => !c.advanced && c.dueDate > nextStatementDue(card, today));
}

/** Advances the last `count` remaining installments (latest first) so they total `newTotal`. */
export function advanceLatest(entry: Entry, card: CreditCard, today: string, count: number, newTotal: number, date = today) {
  const chosen = remainingInstallments(entry, card, today).slice(-Math.max(0, Math.floor(count)));
  if (!chosen.length) return entry.advances ?? {};
  const totalCents = Math.round(chosen.reduce((s, c) => s + c.amount, 0) * 100);
  const offCents = Math.max(0, totalCents - Math.round(newTotal * 100));
  const advances = { ...entry.advances };
  let given = 0;
  chosen.forEach((c, i) => {
    const share = i === chosen.length - 1 ? offCents - given : Math.round((offCents * Math.round(c.amount * 100)) / totalCents);
    given += share;
    advances[String(c.installment)] = { date, discount: share / 100 };
  });
  return advances;
}

/** Upcoming card statements (next first) with how much is still to save; money saved covers the next bill first. */
export function statementSavings(entries: Entry[], card: CreditCard, today: string, saved: number, count = 12, paidDates: string[] = []) {
  const first = fromISO(nextStatementDue(card, today, paidDates));
  let rest = Math.max(0, saved);
  return Array.from({ length: count + paidDates.length }, (_, i) => toISO(dateInMonth(addMonths(first, i), card.dueDay)))
    .filter((due) => !paidDates.includes(due)).slice(0, count).map((due) => {
    const total = Math.round(chargesForCard(entries, card, due, due).reduce((s, c) => s + c.amount, 0) * 100) / 100;
    const covered = Math.min(rest, total);
    rest = Math.round((rest - covered) * 100) / 100;
    return { due, total, saved: covered, left: Math.round((total - covered) * 100) / 100 };
  });
}

export interface PaidStatement { total: number; savedUsed: number }
/** Plans only the unfunded part of a statement, including deposits on both chosen dates. */
export function statementFunding(total: number, saved: number, start: string, deadline: string) {
  const remaining = Math.max(0, Math.round((total - saved) * 100) / 100);
  const excess = Math.max(0, Math.round((saved - total) * 100) / 100);
  const options = start && deadline && start <= deadline ? savingsOptions(remaining, start, deadline).filter((option) => option.frequency !== "monthly") : [];
  return { remaining, excess, options };
}

export type PaidStatements = Record<string, Record<string, PaidStatement>>;

/** Paid bills remain in spending history, but are no longer upcoming payments. */
export function unpaidPayments(schedule: ScheduledPayment[], paid: PaidStatements) {
  return schedule.filter((payment) => !payment.cardId || !paid[payment.cardId]?.[payment.date]);
}

/** Uses reserved money once, retaining any excess for the following bills. */
export function payStatement(entries: Entry[], card: CreditCard, due: string, saved: number) {
  const total = Math.round(chargesForCard(entries, card, due, due).reduce((sum, charge) => sum + charge.amount, 0) * 100) / 100;
  const savedUsed = Math.min(Math.max(0, saved), total);
  return { payment: { total, savedUsed }, remainingSaved: Math.round((saved - savedUsed) * 100) / 100 };
}
