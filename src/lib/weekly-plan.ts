import { fromISO, isSavingsEntry, occurrences, toISO, type Entry } from "@/lib/finance";
import { statementFunding, statementSavings, type CreditCard, type PaidStatements } from "@/lib/cards";

export const WEEKLY_PLAN_KEY = "saldo-weekly-plans";
export const CARD_PLAN_KEY = "saldo-card-funding-plans";
export interface CardFundingPlan { due: string; start: string; deadline: string; frequency: "weekly" | "biweekly" }
export type CardFundingPlans = Record<string, CardFundingPlan>;
export interface WeeklyInputs { income: string; spending: string }
export function moneyInput(value: string) {
  const normalized = value.trim().includes(",") ? value.trim().replace(/\./g, "").replace(",", ".") : value.trim();
  if (!normalized || !/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const amount = Number(normalized);
  return Number.isFinite(amount) ? amount : null;
}
const round = (value: number) => Math.round(value * 100) / 100;
export function shiftDays(date: string, days: number) {
  const d = fromISO(date);
  return toISO(new Date(d.getFullYear(), d.getMonth(), d.getDate() + days));
}
export function mondayOf(date: string) {
  return shiftDays(date, -((fromISO(date).getDay() + 6) % 7));
}

export function weeklyPlan(entries: Entry[], cards: CreditCard[], paid: PaidStatements, saved: Record<string, number>, plans: CardFundingPlans, week: string, income: number, spending: number, today: string) {
  const end = shiftDays(week, 6);
  const direct = entries.filter((e) => e.kind === "expense" && e.paymentMethod !== "card").flatMap((e) =>
    occurrences(e, week, end).map((o) => ({ ...o, saving: isSavingsEntry(e), method: e.paymentMethod === "cash" ? "Cash" : "Pix" })),
  ).sort((a, b) => a.date.localeCompare(b.date));
  const savings = round(direct.filter((o) => o.saving).reduce((sum, o) => sum + o.amount, 0));
  const directCosts = round(direct.filter((o) => !o.saving).reduce((sum, o) => sum + o.amount, 0));
  const priority = (card: CreditCard) => /sicoob/i.test(card.nickname) ? 0 : /nubank/i.test(card.nickname) ? 1 : 2;
  const funding = cards.map((card) => {
    // Past and future weeks are estimates against the current saved balances, not reconstructed history.
    const next = statementSavings(entries, card, today, saved[card.id] ?? 0, 1, Object.keys(paid[card.id] ?? {}))[0]!;
    const plan = plans[card.id];
    let scheduled = 0;
    if (plan && plan.due === next.due && plan.start <= plan.deadline && plan.deadline <= plan.due) {
      const option = statementFunding(next.total, saved[card.id] ?? 0, plan.start, plan.deadline).options.find((o) => o.frequency === plan.frequency);
      if (option) scheduled = Math.min(next.left, round(occurrences({ id: card.id, kind: "expense", name: card.nickname, amount: option.amount, date: plan.start, endDate: plan.deadline, frequency: plan.frequency }, week, end).reduce((sum, o) => sum + o.amount, 0)));
    }
    return { card, due: next.due, total: next.total, needed: next.left, scheduled, extra: 0, after: next.left };
  }).sort((a, b) => priority(a.card) - priority(b.card) || a.due.localeCompare(b.due) || a.card.nickname.localeCompare(b.card.nickname));
  const cardSavings = round(funding.reduce((sum, f) => sum + f.scheduled, 0));
  const budget = round(income - spending);
  const commitments = round(savings + directCosts + cardSavings);
  const remaining = round(budget - commitments);
  let available = Math.max(0, remaining);
  for (const f of funding) {
    f.extra = round(Math.min(available, Math.max(0, f.needed - f.scheduled)));
    f.after = round(Math.max(0, f.needed - f.scheduled - f.extra));
    available = round(available - f.extra);
  }
  return { end, budget, savings, directCosts, cardSavings, commitments, shortfall: Math.max(0, -remaining), unallocated: available, direct, funding };
}