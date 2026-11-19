import { useMemo, useState } from "react";
import { brl, fromISO, isSavingsEntry, toISO, type Entry } from "@/lib/finance";
import { monthlyEquivalent, paymentSchedule, type CreditCard } from "@/lib/cards";

const monthLabel = (ym: string) => fromISO(`${ym}-01`).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
const shortDate = (d: string) => fromISO(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short" });

/** All costs (card bills by due date, Pix/cash by pay date) from the first entry until 12 months after today. */
export function spendingWindow(entries: Entry[], today: string) {
  const expenses = entries.filter((e) => e.kind === "expense");
  const from = expenses.reduce((min, e) => (e.date < min ? e.date : min), today);
  const t = fromISO(today);
  const to = toISO(new Date(t.getFullYear() + 1, t.getMonth(), t.getDate()));
  return { from, to };
}

export function SpendingSection({ entries, cards, today }: { entries: Entry[]; cards: CreditCard[]; today: string }) {
  const [view, setView] = useState<"total" | "month">("total");
  const expenses = useMemo(() => entries.filter((e) => e.kind === "expense"), [entries]);
  const { from, to } = spendingWindow(expenses, today);
  const schedule = useMemo(() => paymentSchedule(expenses, cards, from, to), [expenses, cards, from, to]);
  const months = useMemo(() => [...new Set(schedule.map((p) => p.date.slice(0, 7)))], [schedule]);
  const [month, setMonth] = useState(today.slice(0, 7));
  const sum = (list: typeof schedule) => list.reduce((s, p) => s + p.amount, 0);
  const past = schedule.filter((p) => p.date < today);
  const future = schedule.filter((p) => p.date >= today);
  const years = [...new Set(schedule.map((p) => p.date.slice(0, 4)))];
  const openEnded = expenses.filter((e) => e.frequency !== "once" && !e.endDate);
  const shown = view === "month" ? schedule.filter((p) => p.date.startsWith(month)) : schedule;
  const byMonth = months.map((m) => ({ m, items: shown.filter((p) => p.date.startsWith(m)) })).filter((g) => g.items.length);
  const cardName = (id?: string) => cards.find((c) => c.id === id)?.nickname ?? "Card";

  const Box = ({ label, value, note }: { label: string; value: number; note: string }) => (
    <div className="rounded-2xl border bg-card p-5"><p className="text-xs uppercase tracking-wider text-muted-foreground">{label}</p><p className="mt-2 font-display text-3xl">{brl(value)}</p><p className="mt-1 text-xs text-muted-foreground">{note}</p></div>
  );

  return (
    <section className="space-y-8">
      <div>
        <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-primary">Total expenses</p>
        <h2 className="mt-1 font-display text-3xl">Everything you spend, by date</h2>
        <p className="mt-2 text-sm text-muted-foreground">Card costs are shown on the day the bill is due. Savings are included.</p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Box label="Already spent" value={sum(past)} note={`Since ${shortDate(from)} ${from.slice(0, 4)}`} />
        <Box label="Still to pay (next 12 months)" value={sum(future)} note={`Until ${shortDate(to)} ${to.slice(0, 4)}`} />
        <Box label="This month" value={sum(schedule.filter((p) => p.date.startsWith(today.slice(0, 7))))} note={monthLabel(today.slice(0, 7))} />
      </div>

      {openEnded.length > 0 && (
        <div className="rounded-2xl border bg-card p-5 text-sm">
          <p className="font-medium">Costs with no end date, counted for the next 12 months:</p>
          <ul className="mt-2 space-y-1 text-muted-foreground">
            {openEnded.map((e) => <li key={e.id}>{e.name} — about {brl(monthlyEquivalent(e))} per month{isSavingsEntry(e) ? " (savings)" : ""}</li>)}
          </ul>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
        <div className="space-y-4">
          <div className="rounded-2xl border bg-card p-5">
            <p className="text-sm font-medium">Per year</p>
            <ul className="mt-3 divide-y text-sm">{years.map((y) => <li key={y} className="flex justify-between py-2"><span>{y}</span><span className="font-mono">{brl(sum(schedule.filter((p) => p.date.startsWith(y))))}</span></li>)}</ul>
          </div>
          <div className="rounded-2xl border bg-card p-5">
            <p className="text-sm font-medium">Per month</p>
            <ul className="mt-3 max-h-96 divide-y overflow-auto text-sm">{months.map((m) => (
              <li key={m}><button type="button" onClick={() => { setMonth(m); setView("month"); }} className={`flex w-full justify-between py-2 text-left ${view === "month" && m === month ? "text-primary" : ""} ${m < today.slice(0, 7) ? "text-muted-foreground" : ""}`}><span>{monthLabel(m)}</span><span className="font-mono">{brl(sum(schedule.filter((p) => p.date.startsWith(m))))}</span></button></li>
            ))}</ul>
          </div>
        </div>

        <div className="rounded-2xl border bg-card p-5">
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setView("total")} className={`rounded-full px-4 py-1.5 text-sm ${view === "total" ? "bg-primary text-primary-foreground" : "border"}`}>All dates</button>
            <button type="button" onClick={() => setView("month")} className={`rounded-full px-4 py-1.5 text-sm ${view === "month" ? "bg-primary text-primary-foreground" : "border"}`}>One month</button>
            {view === "month" && (
              <select value={month} onChange={(e) => setMonth(e.target.value)} className="rounded-md border bg-background px-2 py-1.5 text-sm">
                {months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
              </select>
            )}
            <span className="ml-auto font-mono text-sm">Total: {brl(sum(shown))}</span>
          </div>
          {!byMonth.length ? <p className="mt-6 text-sm text-muted-foreground">No costs here yet.</p> : byMonth.map(({ m, items }) => (
            <div key={m} className="mt-6">
              <div className="flex justify-between border-b pb-2 text-sm font-medium"><span>{monthLabel(m)}</span><span className="font-mono">{brl(sum(items))}</span></div>
              <ul className="divide-y">{items.map((p, i) => (
                <li key={`${p.entryId}-${p.date}-${p.installment ?? 0}-${i}`} className={`grid grid-cols-[4rem_minmax(0,1fr)_auto] items-center gap-3 py-2 text-sm ${p.date < today ? "text-muted-foreground" : ""}`}>
                  <time className="text-xs">{shortDate(p.date)}</time>
                  <span className="min-w-0 truncate">{p.name} <span className="text-xs text-muted-foreground">· {p.method === "card" ? cardName(p.cardId) : p.method === "cash" ? "Cash" : "Pix"}{p.installments && p.installments > 1 ? ` ${p.installment}/${p.installments}` : ""}</span></span>
                  <span className="font-mono text-expense">−{brl(p.amount)}</span>
                </li>
              ))}</ul>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
