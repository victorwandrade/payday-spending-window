import { migrateStoredMoney } from "@/lib/money";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { brl, type Entry } from "@/lib/finance";
import { type CreditCard, type PaidStatements } from "@/lib/cards";
import { mondayOf, moneyInput, shiftDays, weeklyPlan, WEEKLY_PLAN_KEY, type CardFundingPlans, type WeeklyInputs } from "@/lib/weekly-plan";

export function WeeklySalaryPlan({ entries, cards, today, saved, paid, plans }: { entries: Entry[]; cards: CreditCard[]; today: string; saved: Record<string, number>; paid: PaidStatements; plans: CardFundingPlans }) {
  const [week, setWeek] = useState(mondayOf(today));
  const [weeks, setWeeks] = useState<Record<string, WeeklyInputs>>({});
  const [draft, setDraft] = useState<WeeklyInputs>({ income: "", spending: "" });
  const [message, setMessage] = useState("");
  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(WEEKLY_PLAN_KEY) ?? "{}");
      const migrated = Object.fromEntries(Object.entries(stored as Record<string, WeeklyInputs>).map(([week, values]) => [week, { income: migrateStoredMoney(values.income), spending: migrateStoredMoney(values.spending) }]));
      setWeeks(migrated); setDraft(migrated[mondayOf(today)] ?? { income: "", spending: "" });
    } catch { setMessage("Your weekly plan could not be loaded. Enter the amounts again."); }
  }, [today]);
  const changeWeek = (value: string) => {
    setWeek(value); setDraft(weeks[value] ?? { income: "", spending: "" }); setMessage("");
  };
  const income = moneyInput(draft.income);
  const spending = moneyInput(draft.spending);
  const plan = income !== null && spending !== null ? weeklyPlan(entries, cards, paid, saved, plans, week, income, spending, today) : null;
  const save = (event: React.FormEvent) => {
    event.preventDefault();
    if (!plan) { setMessage("Enter valid amounts, such as 1500 or 1.500,00."); return; }
    try {
      const updated = { ...weeks, [week]: draft };
      localStorage.setItem(WEEKLY_PLAN_KEY, JSON.stringify(updated));
      setWeeks(updated); setMessage("Weekly plan saved. Your card balances have not changed.");
    } catch { setMessage("Could not save this weekly plan. Please try again."); }
  };
  return <section aria-label="Weekly salary plan" className="mt-8 rounded-2xl border bg-card p-6 sm:p-7">
    <p className="font-mono text-xs uppercase tracking-widest text-primary">Monday payday</p>
    <h2 className="mt-2 font-display text-3xl">Plan your week</h2>
    <p className="mt-2 text-sm text-muted-foreground">Keep your spending money first. Fund scheduled savings and Pix/Cash payments, then Sicoob before Nubank.</p>
    <div className="mt-5 flex flex-wrap items-end gap-3">
      <Button variant="outline" aria-label="Previous week" onClick={() => changeWeek(shiftDays(week, -7))}>Previous week</Button>
      <label className="grid gap-1 text-xs text-muted-foreground">Week starting Monday<Input type="date" value={week} onChange={(e) => { if (e.target.value) changeWeek(mondayOf(e.target.value)); }} /></label>
      <Button variant="outline" aria-label="Next week" onClick={() => changeWeek(shiftDays(week, 7))}>Next week</Button>
      <span className="text-sm text-muted-foreground">Through Sunday {shiftDays(week, 6)}</span>
    </div>
    <form onSubmit={save} className="mt-5 grid gap-4 sm:grid-cols-2">
      <label className="grid gap-1.5 text-sm">How much are you receiving this week?<Input inputMode="decimal" placeholder="R$ 0,00" value={draft.income} onChange={(e) => { setDraft({ ...draft, income: e.target.value }); setMessage(""); }} /></label>
      <label className="grid gap-1.5 text-sm">How much do you want left to spend this week?<Input inputMode="decimal" placeholder="R$ 0,00" value={draft.spending} onChange={(e) => { setDraft({ ...draft, spending: e.target.value }); setMessage(""); }} /></label>
      <div className="sm:col-span-2"><Button type="submit">Save weekly plan</Button><p role="status" className="mt-2 text-sm">{message}</p></div>
    </form>
    {plan ? <div className="mt-5" aria-live="polite">
      <dl className="grid gap-3 text-sm">
        <Row label="Available for payments (income − spending money)" value={plan.budget} />
        <Row label="Scheduled goal savings" value={plan.savings} />
        <Row label="Scheduled Pix / Cash costs" value={plan.directCosts} />
        <Row label="Scheduled credit-card savings" value={plan.cardSavings} />
      </dl>
      {plan.shortfall > 0 && <p className="mt-4 rounded-lg border border-destructive p-3 text-sm text-destructive">Short by {brl(plan.shortfall)}. Reduce spending money or adjust scheduled payments. No extra card savings can be allocated.</p>}
      <h3 className="mt-6 font-medium">Suggested card savings this week</h3>
      <p className="mt-1 text-xs text-muted-foreground">Scheduled contributions are included once. Extra money fills each next unpaid statement, without exceeding what is still needed. Other cards follow Nubank.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {plan.funding.map((f) => <article key={f.card.id} className="rounded-xl border p-4">
          <h4 className="font-medium">{f.card.nickname}</h4><p className="mt-1 text-xs text-muted-foreground">Next unpaid statement: {f.due}</p>
          <dl className="mt-3 grid gap-2 text-sm"><Row label="Still needed now" value={f.needed} /><Row label="Scheduled contribution" value={f.scheduled} /><Row label="Extra from this week" value={f.extra} /><Row label="Total suggested" value={f.scheduled + f.extra} /><Row label="Still needed after this plan" value={f.after} /></dl>
        </article>)}
      </div>
      {!cards.length && <p className="mt-3 text-sm text-muted-foreground">Add your credit cards to see savings allocations.</p>}
      <p className="mt-4 text-sm">Unallocated after funding next statements: <span className="font-mono">{brl(plan.unallocated)}</span></p>
      <details className="mt-4 text-sm"><summary className="cursor-pointer">Scheduled savings & direct payments this week ({plan.direct.length})</summary><ul className="mt-3 space-y-2">{plan.direct.map((o) => <li key={`${o.entryId}-${o.date}`} className="flex justify-between gap-3"><span>{o.date} · {o.name} · {o.saving ? "Savings" : o.method}</span><span className="shrink-0 font-mono">{brl(o.amount)}</span></li>)}</ul></details>
      <p className="mt-4 text-xs text-muted-foreground">Planning only: no money is moved or marked saved. Save credit-card schedules in Savings to include them here. Calculations use current card balances, even when viewing another week; saved weekly inputs are not a spending history.</p>
    </div> : <p className="mt-4 text-sm text-muted-foreground">Enter both amounts to calculate this week’s plan.</p>}
  </section>;
}
function Row({ label, value }: { label: string; value: number }) {
  return <div className="flex justify-between gap-3"><dt className="text-muted-foreground">{label}</dt><dd className="shrink-0 font-mono">{brl(value)}</dd></div>;
}