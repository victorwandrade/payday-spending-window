import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { brl, fromISO, occurrences, periodRange, savingsOptions, savingsProgress, summarize, toISO, type Entry, type Frequency, type Kind, type SavingsProgress } from "@/lib/finance";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Saldo — Recurring Costs Tracker (R$)" },
      { name: "description", content: "Track income and recurring expenses in Brazilian reais and see what's left to spend." },
      { property: "og:title", content: "Saldo — Recurring Costs Tracker" },
      { property: "og:description", content: "See what's left to spend weekly, biweekly or monthly." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

const KEY = "saldo-entries";
type Period = Exclude<Frequency, "once">;
const freqLabel: Record<Frequency, string> = { once: "One time", weekly: "Weekly", biweekly: "Biweekly", monthly: "Monthly" };
const fmtDate = (s: string) => fromISO(s).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });

function Index() {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [period, setPeriod] = useState<Period>("monthly");
  const [today, setToday] = useState("");

  useEffect(() => {
    try { setEntries(JSON.parse(localStorage.getItem(KEY) || "[]")); } catch { /* ignore */ }
    setToday(toISO(new Date()));
    setLoaded(true);
  }, []);
  useEffect(() => { if (loaded) localStorage.setItem(KEY, JSON.stringify(entries)); }, [entries, loaded]);

  const range = today ? periodRange(today, period) : null;
  const sum = useMemo(() => (range ? summarize(entries, range.from, range.to) : null), [entries, range?.from, range?.to]);

  const add = (e: Entry) => setEntries((p) => [...p, e]);
  const remove = (id: string) => setEntries((p) => p.filter((e) => e.id !== id));
  const override = (id: string, date: string) => {
    const v = prompt(`New amount for ${fmtDate(date)} (R$)`);
    if (v == null) return;
    const n = parseFloat(v.replace(",", "."));
    if (isNaN(n)) return;
    setEntries((p) => p.map((e) => (e.id === id ? { ...e, overrides: { ...e.overrides, [date]: n } } : e)));
  };

  return (
    <main className="min-h-screen bg-background">
      <div className="mx-auto max-w-5xl px-5 py-10">
        <header className="mb-8">
          <p className="font-mono text-xs uppercase tracking-[0.3em] text-muted-foreground">Saldo</p>
          <h1 className="font-display text-4xl md:text-5xl text-foreground">What's left to spend</h1>
        </header>

        <section className="rounded-2xl bg-card p-6 shadow-soft border">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex gap-1 rounded-full bg-muted p-1">
              {(["weekly", "biweekly", "monthly"] as Period[]).map((p) => (
                <button key={p} onClick={() => setPeriod(p)}
                  className={`rounded-full px-4 py-1.5 text-sm transition ${period === p ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>
                  {freqLabel[p]}
                </button>
              ))}
            </div>
            {range && <p className="text-sm text-muted-foreground">{fmtDate(range.from)} → {fmtDate(range.to)}</p>}
          </div>
          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            <Stat label="Income" value={sum?.income ?? 0} tone="text-income" />
            <Stat label="Expenses" value={sum?.expense ?? 0} tone="text-expense" />
            <Stat label="Left over" value={sum?.left ?? 0} tone={(sum?.left ?? 0) < 0 ? "text-expense" : "text-foreground"} big />
          </div>
        </section>

        <div className="mt-8 grid gap-6 md:grid-cols-2">
          <EntryForm kind="income" onAdd={add} defaultDate={today} />
          <EntryForm kind="expense" onAdd={add} defaultDate={today} />
        </div>

        <SavingsPlanner today={today} onAdd={add} />
        {today && <SavingsPlans entries={entries} today={today} />}

        <section className="mt-8 rounded-2xl border bg-card p-6">
          <h2 className="font-display text-2xl mb-4">Timeline for this period</h2>
          {!sum?.timeline.length ? <p className="text-sm text-muted-foreground">Nothing scheduled in this period yet.</p> : (
            <ul className="divide-y">
              {sum.timeline.map((o) => (
                <li key={o.entryId + o.date} className="flex items-center justify-between gap-3 py-3">
                  <div>
                    <p className="font-medium">{o.name}</p>
                    <p className="text-xs text-muted-foreground">{fmtDate(o.date)}</p>
                  </div>
                  <div className="flex items-center gap-4 text-right">
                    <button onClick={() => override(o.entryId, o.date)} className="text-xs text-muted-foreground underline-offset-4 hover:underline">change value</button>
                    <span className={`font-mono ${o.kind === "income" ? "text-income" : "text-expense"}`}>{o.kind === "income" ? "+" : "−"}{brl(o.amount)}</span>
                    <span className="w-28 font-mono text-sm text-muted-foreground">{brl(o.balance)}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="mt-8 rounded-2xl border bg-card p-6">
          <h2 className="font-display text-2xl mb-4">All entries</h2>
          {!entries.length ? <p className="text-sm text-muted-foreground">Add your salary and bills above.</p> : (
            <ul className="divide-y">
              {entries.map((e) => {
                const next = today ? occurrences(e, today, "9999-12-31")[0] : undefined;
                return (
                  <li key={e.id} className="flex items-center justify-between py-3">
                    <div>
                      <p className="font-medium">{e.name} <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{freqLabel[e.frequency]}</span></p>
                      <p className="text-xs text-muted-foreground">{next ? `Next: ${fmtDate(next.date)}` : "Finished"}{e.endDate ? ` · Last: ${fmtDate(e.endDate)}` : ""}</p>
                    </div>
                    <div className="flex items-center gap-4">
                      <span className={`font-mono ${e.kind === "income" ? "text-income" : "text-expense"}`}>{brl(e.amount)}</span>
                      <Button variant="ghost" size="sm" onClick={() => remove(e.id)}>Remove</Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}

function Stat({ label, value, tone, big }: { label: string; value: number; tone: string; big?: boolean }) {
  return (
    <div className={`rounded-xl p-4 ${big ? "bg-accent" : "bg-muted"}`}>
      <p className="text-xs uppercase tracking-widest text-muted-foreground">{label}</p>
      <p className={`mt-1 font-display ${big ? "text-4xl" : "text-2xl"} ${tone}`}>{brl(value)}</p>
    </div>
  );
}

function EntryForm({ kind, onAdd, defaultDate }: { kind: Kind; onAdd: (e: Entry) => void; defaultDate: string }) {
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState("");
  const [frequency, setFrequency] = useState<Frequency>("monthly");
  const [endDate, setEndDate] = useState("");
  const isIncome = kind === "income";
  const input = "w-full rounded-lg border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring";

  return (
    <form className="rounded-2xl border bg-card p-6"
      onSubmit={(ev) => {
        ev.preventDefault();
        const n = parseFloat(amount.replace(",", "."));
        const d = date || defaultDate;
        if (!n || !d) return;
        onAdd({ id: crypto.randomUUID(), kind, name: name || (isIncome ? "Salary" : "Expense"), amount: n, date: d, frequency, endDate: frequency !== "once" && endDate ? endDate : undefined });
        setName(""); setAmount(""); setEndDate("");
      }}>
      <h2 className={`font-display text-2xl mb-4 ${isIncome ? "text-income" : "text-expense"}`}>{isIncome ? "Add income" : "Add expense"}</h2>
      <div className="grid gap-3">
        <input className={input} placeholder={isIncome ? "Salary" : "Credit card"} value={name} onChange={(e) => setName(e.target.value)} />
        <div className="grid grid-cols-2 gap-3">
          <input className={input} inputMode="decimal" placeholder="R$ 0,00" value={amount} onChange={(e) => setAmount(e.target.value)} required />
          <input className={input} type="date" value={date || defaultDate} onChange={(e) => setDate(e.target.value)} />
        </div>
        <select className={input} value={frequency} onChange={(e) => setFrequency(e.target.value as Frequency)}>
          {(Object.keys(freqLabel) as Frequency[]).map((f) => <option key={f} value={f}>{freqLabel[f]}</option>)}
        </select>
        {frequency !== "once" && (
          <label className="grid gap-1 text-xs text-muted-foreground">
            Last payment (optional — leave empty if it never ends)
            <input className={input} type="date" value={endDate} min={date || defaultDate} onChange={(e) => setEndDate(e.target.value)} />
          </label>
        )}
        <Button type="submit" variant={isIncome ? "default" : "secondary"}>Add</Button>
      </div>
    </form>
  );
}

function SavingsPlanner({ today, onAdd }: { today: string; onAdd: (e: Entry) => void }) {
  const [name, setName] = useState("");
  const [target, setTarget] = useState("");
  const [deadline, setDeadline] = useState("");
  const [start, setStart] = useState("");
  const [added, setAdded] = useState<string | null>(null);
  const input = "w-full rounded-lg border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring";
  const s = start || today;
  const t = parseFloat(target.replace(",", "."));
  const options = t > 0 && deadline && s && deadline >= s ? savingsOptions(t, s, deadline) : [];
  const label = name || "Savings";

  return (
    <section className="mt-8 rounded-2xl border bg-card p-6">
      <h2 className="font-display text-2xl">Savings plan</h2>
      <p className="mb-4 text-sm text-muted-foreground">Set a goal and pick how often to put money aside. It's added as an expense so it comes out of what's left to spend.</p>
      <div className="grid gap-3 sm:grid-cols-4">
        <label className="grid gap-1 text-xs text-muted-foreground">Goal
          <input className={input} placeholder="Wedding trip" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="grid gap-1 text-xs text-muted-foreground">Amount
          <input className={input} inputMode="decimal" placeholder="R$ 3500" value={target} onChange={(e) => setTarget(e.target.value)} /></label>
        <label className="grid gap-1 text-xs text-muted-foreground">First saving on
          <input className={input} type="date" value={s} onChange={(e) => setStart(e.target.value)} /></label>
        <label className="grid gap-1 text-xs text-muted-foreground">Reach it by
          <input className={input} type="date" value={deadline} min={s} onChange={(e) => setDeadline(e.target.value)} /></label>
      </div>
      {options.length > 0 && (
        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          {options.map((o) => (
            <div key={o.frequency} className={`rounded-xl p-4 ${o.frequency === "biweekly" ? "bg-accent" : "bg-muted"}`}>
              <p className="text-xs uppercase tracking-widest text-muted-foreground">{freqLabel[o.frequency]}</p>
              <p className="mt-1 font-display text-3xl">{brl(o.amount)}</p>
              <p className="text-xs text-muted-foreground">{o.payments} payments · last on {fmtDate(o.lastDate)}</p>
              <Button className="mt-3 w-full" size="sm" variant={o.frequency === "biweekly" ? "default" : "secondary"}
                onClick={() => {
                  onAdd({ id: crypto.randomUUID(), kind: "expense", name: `Savings: ${label}`, amount: o.amount, date: s, frequency: o.frequency, endDate: o.lastDate, savings: { target: t, deadline } });
                  setAdded(`${freqLabel[o.frequency]} saving of ${brl(o.amount)} added to expenses.`);
                }}>Add to expenses</Button>
            </div>
          ))}
        </div>
      )}
      {added && <p className="mt-3 text-sm text-income">{added}</p>}
    </section>
  );
}

function SavingsPlans({ entries, today }: { entries: Entry[]; today: string }) {
  const plans = entries.map((e) => savingsProgress(e, today)).filter((p): p is SavingsProgress => p !== null);
  return (
    <section className="mt-8 rounded-2xl border bg-card p-6">
      <h2 className="font-display text-2xl">Savings progress</h2>
      <p className="mb-4 text-sm text-muted-foreground">What each goal has collected so far and what's still missing.</p>
      {!plans.length ? (
        <p className="text-sm text-muted-foreground">No savings plans yet — set a goal above and add it to expenses.</p>
      ) : (
        <>
          <ul className="grid gap-4 sm:grid-cols-2">
            {plans.map((p) => {
              const status = p.done ? "Goal reached" : p.missed ? "Past your date" : "In progress";
              const tone = p.done ? "text-income" : p.missed ? "text-expense" : "text-muted-foreground";
              return (
                <li key={p.entryId} className="rounded-xl border bg-background p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-medium">{p.name.replace(/^Savings:\s*/, "")}</p>
                      <p className="text-xs text-muted-foreground">{brl(p.target)} by {fmtDate(p.deadline)} · {freqLabel[p.frequency]} {brl(p.perPayment)}</p>
                    </div>
                    <span className={`shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs ${tone}`}>{status}</span>
                  </div>
                  <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${p.percent}%` }} />
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    <div>
                      <p className="text-xs uppercase tracking-widest text-muted-foreground">Saved</p>
                      <p className="font-mono text-lg text-income">{brl(p.saved)}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs uppercase tracking-widest text-muted-foreground">Left</p>
                      <p className={`font-mono text-lg ${p.left > 0 ? "text-expense" : "text-income"}`}>{brl(p.left)}</p>
                    </div>
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">
                    {p.paidCount} of {p.totalPayments} payments made
                    {p.nextDate ? ` · next on ${fmtDate(p.nextDate)}` : " · nothing left to pay"}
                  </p>
                </li>
              );
            })}
          </ul>
          <p className="mt-4 text-xs text-muted-foreground">"Saved" counts the payments already due up to today.</p>
        </>
      )}
    </section>
  );
}
