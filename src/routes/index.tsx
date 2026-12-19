import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useId, useMemo, useState } from "react";
import {
  ArrowRight,
  Banknote,
  Calendar,
  ChevronLeft,
  ChevronRight,
  CreditCard as CreditCardIcon,
  Layers,
  Pencil,
  PiggyBank,
  TrendingUp,
  Plus,
  Receipt,
  Repeat,
  Trash2,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SpendingSection } from "@/components/SpendingSection";
import { StatementPaymentControls } from "@/components/StatementPaymentControls";
import { StatementSavingsPlanner } from "@/components/StatementSavingsPlanner";
import { WeeklySalaryPlan } from "@/components/WeeklySalaryPlan";
import { CARD_PLAN_KEY, WEEKLY_PLAN_KEY, type CardFundingPlan, type CardFundingPlans } from "@/lib/weekly-plan";
import { parseReais, formatReaisInput, migrateStoredMoney, MONEY_HELP } from "@/lib/money";
import { BackupControls } from "@/components/BackupControls";
import { CostList } from "@/components/CostList";
import { brl, deadlineFromDuration, fromISO, isSavingsEntry, occurrences, savingsOptions, savingsProgress, toISO, type DurationUnit, type Entry, type Frequency } from "@/lib/finance";
import {
  billForPurchase,
  cashFlow,
  cardCharges,
  chargesForCard,
  monthlyEquivalent,
  nextStatementDue,
  statementSavings,
  payStatement,
  unpaidPayments,
  type PaidStatements,
  remainingInstallments,
  advanceLatest,
  paymentSchedule,
  type CreditCard,
} from "@/lib/cards";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Saldo — Recurring costs & credit cards" },
      { name: "description", content: "Track recurring costs, credit-card bills and installments in Brazilian reais." },
      { property: "og:title", content: "Saldo — Recurring costs & credit cards" },
      { property: "og:description", content: "Know every recurring payment and what is due on each credit card." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

const ENTRY_KEY = "saldo-cost-entries";
const CARD_KEY = "saldo-credit-cards";
const LEGACY_KEY = "saldo-entries";
const CARD_SAVED_KEY = "saldo-card-savings";
const CARD_BILLING_KEY = "saldo-card-billing";
const inputClass = "w-full rounded-lg border bg-background px-3 py-2.5 text-sm text-foreground outline-none transition focus:ring-2 focus:ring-ring";
const freqLabel: Record<Frequency, string> = { once: "One time", weekly: "Weekly", biweekly: "Every 2 weeks", monthly: "Monthly" };
const fmtDate = (date: string) => fromISO(date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const fmtShortDate = (date: string) => fromISO(date).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
const monthName = (month: string) => fromISO(`${month}-01`).toLocaleDateString("en-US", { month: "long", year: "numeric" });

function monthRange(month: string) {
  const start = fromISO(`${month}-01`);
  return { from: toISO(start), to: toISO(new Date(start.getFullYear(), start.getMonth() + 1, 0)) };
}

function shiftMonth(month: string, amount: number) {
  const date = fromISO(`${month}-01`);
  return toISO(new Date(date.getFullYear(), date.getMonth() + amount, 1)).slice(0, 7);
}

function addDays(date: string, days: number) {
  const value = fromISO(date);
  return toISO(new Date(value.getFullYear(), value.getMonth(), value.getDate() + days));
}

function methodLabel(entry: Entry, cards: CreditCard[]) {
  if (entry.paymentMethod === "card") return cards.find((card) => card.id === entry.cardId)?.nickname ?? "Credit card";
  return entry.paymentMethod === "cash" ? "Cash" : "Pix";
}

function Index() {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [cards, setCards] = useState<CreditCard[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [today, setToday] = useState("");
  const [selectedMonth, setSelectedMonth] = useState("");

  useEffect(() => {
    try {
      const saved = localStorage.getItem(ENTRY_KEY);
      if (saved !== null) {
        setEntries(JSON.parse(saved));
      } else {
        const legacy = JSON.parse(localStorage.getItem(LEGACY_KEY) || "[]") as Entry[];
        setEntries(legacy.map((entry) => entry.kind === "expense" ? { ...entry, paymentMethod: entry.paymentMethod ?? "pix" } : entry));
      }
      setCards(JSON.parse(localStorage.getItem(CARD_KEY) || "[]"));
    } catch {
      setEntries([]);
      setCards([]);
    }
    const now = toISO(new Date());
    setToday(now);
    setSelectedMonth(now.slice(0, 7));
    setLoaded(true);
  }, []);

  useEffect(() => { if (loaded) localStorage.setItem(ENTRY_KEY, JSON.stringify(entries)); }, [entries, loaded]);
  useEffect(() => { if (loaded) localStorage.setItem(CARD_KEY, JSON.stringify(cards)); }, [cards, loaded]);

  const [cardSaved, setCardSaved] = useState<Record<string, number>>({});
  const [paid, setPaid] = useState<PaidStatements>({});
  const [fundingPlans, setFundingPlans] = useState<CardFundingPlans>({});
  useEffect(() => {
    try { setFundingPlans(JSON.parse(localStorage.getItem(CARD_PLAN_KEY) ?? "{}")); } catch { setFundingPlans({}); }
  }, []);
  const saveFundingPlan = (id: string, plan: CardFundingPlan | null) => {
    const updated = { ...fundingPlans };
    if (plan) updated[id] = plan; else delete updated[id];
    localStorage.setItem(CARD_PLAN_KEY, JSON.stringify(updated));
    setFundingPlans(updated);
  };
  useEffect(() => {
    try {
      const billing = localStorage.getItem(CARD_BILLING_KEY);
      if (billing) {
        const state = JSON.parse(billing);
        setCardSaved(state.saved ?? {}); setPaid(state.paid ?? {});
      } else setCardSaved(JSON.parse(localStorage.getItem(CARD_SAVED_KEY) || "{}"));
    } catch { setCardSaved({}); setPaid({}); }
  }, []);
  const persistBilling = (saved: Record<string, number>, payments: PaidStatements) => {
    localStorage.setItem(CARD_BILLING_KEY, JSON.stringify({ saved, paid: payments }));
    setCardSaved(saved); setPaid(payments);
  };
  const saveCardSaved = (id: string, value: number) => persistBilling({ ...cardSaved, [id]: value }, paid);
  const markPaid = (card: CreditCard, due: string) => {
    if (paid[card.id]?.[due]) return;
    const result = payStatement(entries, card, due, cardSaved[card.id] ?? 0);
    try {
      persistBilling({ ...cardSaved, [card.id]: result.remainingSaved }, { ...paid, [card.id]: { ...paid[card.id], [due]: result.payment } });
    } catch { window.alert("Could not save the payment. Please try again. Your statement has not been marked paid."); }
  };
  const undoPaid = (card: CreditCard, due: string) => {
    const payment = paid[card.id]?.[due];
    if (!payment) return;
    const remaining = { ...paid[card.id] }; delete remaining[due];
    try {
      persistBilling({ ...cardSaved, [card.id]: Math.round(((cardSaved[card.id] ?? 0) + payment.savedUsed) * 100) / 100 }, { ...paid, [card.id]: remaining });
    } catch { window.alert("Could not undo the payment. Please try again."); }
  };
  const [tab, setTab] = useState<"overview" | "cards" | "costs" | "savings" | "spending">("overview");
  const recurring = entries.filter((entry) => entry.kind === "expense" && entry.frequency !== "once" && !isSavingsEntry(entry));
  const activeRecurring = recurring.filter((entry) => !entry.endDate || !today || entry.endDate >= today);
  const recurringMonthly = activeRecurring.reduce((sum, entry) => sum + monthlyEquivalent(entry), 0);
  const next30 = today ? unpaidPayments(paymentSchedule(entries, cards, today, addDays(today, 29)), paid) : [];
  const upcoming = today ? unpaidPayments(paymentSchedule(entries, cards, today, addDays(today, 179)), paid) : [];

  const addEntry = (entry: Entry) => setEntries((current) => [...current, entry]);
  const addCard = (card: CreditCard) => {
    setCards((current) => [...current, card]);
    return card;
  };
  const removeEntry = (id: string) => setEntries((current) => current.filter((entry) => entry.id !== id));
  const removeCard = (id: string) => {
    if (entries.some((entry) => entry.cardId === id)) {
      window.alert("This card still has expenses. Remove or move those expenses before removing the card.");
      return;
    }
    setCards((current) => current.filter((card) => card.id !== id));
  };
  const [confirmClear, setConfirmClear] = useState(false);
  const clearAll = () => {
    [ENTRY_KEY, CARD_KEY, LEGACY_KEY, SALARY_KEY, CARD_SAVED_KEY, CARD_BILLING_KEY, WEEKLY_PLAN_KEY, CARD_PLAN_KEY].forEach((key) => localStorage.removeItem(key));
    setEntries([]); setCards([]); setConfirmClear(false);
    window.location.reload();
  };
  const advance = (id: string, advances: NonNullable<Entry["advances"]>) =>
    setEntries((current) => current.map((item) => item.id === id ? { ...item, advances } : item));
  const updateAmount = (id: string) => {
    const entry = entries.find((item) => item.id === id);
    if (!entry) return;
    const value = window.prompt(`New recurring amount for ${entry.name} (R$)`, formatReaisInput(entry.amount));
    if (value === null) return;
    const amount = parseReais(value);
    if (amount === null || amount <= 0) { window.alert(MONEY_HELP); return; }
    setEntries((current) => current.map((item) => item.id === id ? { ...item, amount } : item));
  };

  return (
    <main className="min-h-screen bg-background">
      <div className="mx-auto max-w-7xl px-5 py-6 sm:px-8 lg:px-10">
        <nav className="flex items-center justify-between border-b pb-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <Wallet className="h-5 w-5" />
            </div>
            <div>
              <p className="font-display text-2xl leading-none">Saldo</p>
              <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.22em] text-muted-foreground">Recurring costs</p>
            </div>
          </div>
          {today && (
            <div className="hidden items-center gap-2 text-sm text-muted-foreground sm:flex">
              <Calendar className="h-4 w-4" />
              {fmtDate(today)}
            </div>
          )}
        </nav>

        {loaded && <BackupControls />}

        <header className="grid gap-6 py-10 md:grid-cols-[1fr_auto] md:items-end lg:py-14">
          <div className="max-w-3xl">
            <p className="mb-3 font-mono text-xs uppercase tracking-[0.25em] text-primary">Your monthly rhythm</p>
            <h1 className="font-display text-4xl leading-tight text-foreground sm:text-5xl lg:text-6xl">Know what’s coming.<br />Every month.</h1>
            <p className="mt-4 max-w-2xl text-base leading-relaxed text-muted-foreground">Recurring costs, card bills and installments in one clear view — all in Brazilian reais.</p>
          </div>
          <button type="button" onClick={() => setTab("costs")} className="inline-flex w-fit items-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-medium text-primary-foreground shadow-soft transition hover:opacity-90">
            Add a cost <ArrowRight className="h-4 w-4" />
          </button>
        </header>

        <div role="tablist" aria-label="Sections" className="mb-8 flex flex-wrap gap-2 border-b pb-4">
          {([["overview", "Salary & left over", TrendingUp], ["cards", "Credit cards", CreditCardIcon], ["costs", "Recurring costs", Repeat], ["savings", "Savings", PiggyBank], ["spending", "Total expenses", Calendar]] as const).map(([id, label, Icon]) => (
            <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition ${tab === id ? "bg-primary text-primary-foreground" : "bg-card border text-muted-foreground hover:text-foreground"}`}>
              <Icon className="h-4 w-4" /> {label}
            </button>
          ))}
        </div>

        {tab === "overview" && today && (
          <>
            <section aria-label="Cost overview" className="grid gap-4 md:grid-cols-3">
              <RecurringTotal entries={activeRecurring} total={recurringMonthly} />
              <NextStatement entries={entries} cards={cards} today={today} saved={cardSaved} paid={paid} onPaid={markPaid} onUndo={undoPaid} />
              <OverviewCard icon={<Receipt className="h-5 w-5" />} label="Due in the next 30 days" value={next30.reduce((sum, payment) => sum + payment.amount, 0)} note={`${next30.length} scheduled ${next30.length === 1 ? "payment" : "payments"}`} />
            </section>
            <WeeklySalaryPlan entries={entries} cards={cards} today={today} saved={cardSaved} paid={paid} plans={fundingPlans} />
            <details className="mt-6"><summary className="cursor-pointer text-sm font-medium">Monthly salary overview</summary><SalarySection entries={entries} cards={cards} today={today} /></details>
          </>
        )}

        {tab === "cards" && (
          <>
            {today && selectedMonth && <CreditCardCosts entries={entries} cards={cards} today={today} month={selectedMonth} onMonthChange={setSelectedMonth} />}
            {today && <SplitPurchases entries={entries} cards={cards} today={today} onAdvance={advance} />}
            <div className="mt-8"><CardManager cards={cards} onAdd={addCard} onRemove={removeCard} /></div>
          </>
        )}

        {tab === "costs" && (
          <>
            <ExpenseForm cards={cards} today={today} onAdd={addEntry} onAddCard={addCard} />
            <CostList entries={entries} cards={cards} onRemove={removeEntry} onSave={(e) => setEntries((current) => current.map((item) => item.id === e.id ? e : item))} />
            <UpcomingPayments entries={entries} cards={cards} payments={upcoming} />
          </>
        )}

        {tab === "spending" && today && <SpendingSection entries={entries} cards={cards} today={today} />}

        {tab === "savings" && today && <CardSavings entries={entries} cards={cards} today={today} saved={cardSaved} onSave={saveCardSaved} paid={paid} onPaid={markPaid} onUndo={undoPaid} plans={fundingPlans} onPlanSave={saveFundingPlan} />}
        {tab === "savings" && today && <SavingsSection entries={entries} today={today} onAdd={addEntry} onRemove={removeEntry} />}

        <footer className="mt-10 flex flex-col gap-2 border-t py-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <p>Your costs are saved on this device.</p>
            {confirmClear ? (
              <span className="flex items-center gap-2">
                <span className="text-destructive">Delete all cards, costs, savings and salary?</span>
                <Button size="sm" variant="destructive" onClick={clearAll}>Yes, clear everything</Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirmClear(false)}>Cancel</Button>
              </span>
            ) : (
              <Button size="sm" variant="outline" onClick={() => setConfirmClear(true)}><Trash2 className="h-4 w-4" /> Clear everything</Button>
            )}
          </div>
          <p>Card purchases appear in the bill where their payment is due.</p>
        </footer>
      </div>
    </main>
  );
}

function OverviewCard({ icon, label, value, note, featured = false }: { icon: React.ReactNode; label: string; value: number; note: string; featured?: boolean }) {
  return (
    <article className={`rounded-2xl border p-5 ${featured ? "bg-primary text-primary-foreground shadow-soft" : "bg-card"}`}>
      <div className="flex items-center justify-between">
        <p className={`text-xs font-medium uppercase tracking-[0.15em] ${featured ? "text-primary-foreground/75" : "text-muted-foreground"}`}>{label}</p>
        <span className={featured ? "text-primary-foreground/75" : "text-primary"}>{icon}</span>
      </div>
      <p className="mt-5 font-display text-3xl sm:text-4xl">{brl(value)}</p>
      <p className={`mt-2 text-xs ${featured ? "text-primary-foreground/70" : "text-muted-foreground"}`}>{note}</p>
    </article>
  );
}

function RecurringTotal({ entries, total }: { entries: Entry[]; total: number }) {
  return (
    <article className="rounded-2xl border bg-primary p-5 text-primary-foreground shadow-soft">
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium uppercase tracking-[0.15em] text-primary-foreground/75">Recurring costs / month</p>
        <Repeat className="h-5 w-5 text-primary-foreground/75" />
      </div>
      <p className="mt-5 font-display text-3xl sm:text-4xl">{brl(total)}</p>
      {!entries.length ? <p className="mt-2 text-xs text-primary-foreground/70">No recurring costs yet — add one in “Recurring costs”.</p> : (
        <ul className="mt-3 space-y-1 text-xs">
          {entries.map((entry) => (
            <li key={entry.id} className="flex justify-between gap-3"><span className="truncate text-primary-foreground/80">{entry.name}</span><span className="font-mono">{brl(monthlyEquivalent(entry))}</span></li>
          ))}
        </ul>
      )}
    </article>
  );
}

function NextStatement({ entries, cards, today, saved, paid, onPaid, onUndo }: { entries: Entry[]; cards: CreditCard[]; today: string; saved: Record<string, number> } & PaymentProps) {
  const [filter, setFilter] = useState("all");
  const perCard = cards.map((card) => {
    const due = nextStatementDue(card, today, Object.keys(paid[card.id] ?? {}));
    const next = statementSavings(entries, card, today, saved[card.id] ?? 0, 1, Object.keys(paid[card.id] ?? {}))[0];
    return { card, due, total: chargesForCard(entries, card, due, due).reduce((sum, charge) => sum + charge.amount, 0), left: next?.left ?? 0 };
  });
  const selected = perCard.find((item) => item.card.id === filter);
  const total = selected ? selected.total : perCard.reduce((sum, item) => sum + item.total, 0);
  const left = selected ? selected.left : perCard.reduce((sum, item) => sum + item.left, 0);
  return (
    <article className="rounded-2xl border bg-card p-5">
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium uppercase tracking-[0.15em] text-muted-foreground">Next statement</p>
        <CreditCardIcon className="h-5 w-5 text-primary" />
      </div>
      <p className="mt-5 font-display text-3xl sm:text-4xl">{brl(total)}</p>
      {cards.length > 0 && <p className="mt-1 text-sm"><span className="text-muted-foreground">Still to save: </span><span className={`font-mono font-medium ${left > 0 ? "text-expense" : "text-income"}`}>{brl(left)}</span></p>}
      <p className="mt-2 text-xs text-muted-foreground">{!cards.length ? "Add a card to see your next bill." : selected ? `${selected.card.nickname} · due ${fmtShortDate(selected.due)}` : `All ${cards.length} ${cards.length === 1 ? "card" : "cards"}`}</p>
      {cards.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {[{ id: "all", label: "Total" }, ...cards.map((card) => ({ id: card.id, label: card.nickname }))].map((option) => (
            <button key={option.id} onClick={() => setFilter(option.id)} aria-pressed={filter === option.id} className={`rounded-full border px-3 py-1 text-xs transition ${filter === option.id ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"}`}>{option.label}</button>
          ))}
        </div>
      )}
      {!selected && perCard.length > 1 && (
        <ul className="mt-3 space-y-1 text-xs">
          {perCard.map((item) => <li key={item.card.id} className="flex justify-between"><span className="text-muted-foreground">{item.card.nickname} · {fmtShortDate(item.due)}</span><span className="font-mono">{brl(item.total)}</span></li>)}
        </ul>
      )}
      {(selected ? [selected] : perCard).map((item) => <StatementPaymentControls key={item.card.id} card={item.card} due={item.due} entries={entries} saved={saved[item.card.id] ?? 0} paid={paid[item.card.id] ?? {}} onPaid={onPaid} onUndo={onUndo} />)}
    </article>
  );
}

function SplitPurchases({ entries, cards, today, onAdvance }: { entries: Entry[]; cards: CreditCard[]; today: string; onAdvance: (id: string, advances: NonNullable<Entry["advances"]>) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const [count, setCount] = useState("1");
  const [cost, setCost] = useState("");
  const splits = entries.flatMap((entry) => {
    const card = cards.find((item) => item.id === entry.cardId);
    if (!card || entry.paymentMethod !== "card") return [];
    const left = remainingInstallments(entry, card, today);
    return left.length ? [{ entry, card, left }] : [];
  });
  if (!splits.length) return null;
  const close = () => { setOpen(null); setCount("1"); setCost(""); };
  return (
    <section className="mt-8 rounded-2xl border bg-card p-6 sm:p-7">
      <SectionTitle eyebrow="Pay early" title="Split purchases" description="Advance installments into your next bill. The last ones are paid off first." />
      <ul className="mt-6 divide-y">
        {splits.map(({ entry, card, left }) => {
          const n = Math.min(left.length, Math.max(1, Math.floor(Number(count) || 1)));
          const chosen = left.slice(-n);
          const original = Math.round(chosen.reduce((s, c) => s + c.amount, 0) * 100) / 100;
          const typed = cost.trim() === "" ? original : parseReais(cost);
          const valid = typed !== null && typed > 0 && typed <= original;
          return (
          <li key={entry.id} className="py-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-medium">{entry.name}</p>
                <p className="mt-1 text-xs text-muted-foreground">{card.nickname} · {left.length} of {entry.installments} installments still to come · {brl(left.reduce((s, c) => s + c.amount, 0))}</p>
              </div>
              <Button size="sm" variant={open === entry.id ? "default" : "outline"} onClick={() => { close(); setOpen(entry.id); }}>Advance payment</Button>
            </div>
            {open === entry.id && (
              <div className="mt-4 rounded-xl border bg-muted/40 p-4 text-sm">
                <label className="block">How many installments are you advancing? (up to {left.length})
                  <input className={inputClass + " mt-1"} type="number" min={1} max={left.length} value={count} onChange={(event) => { setCount(event.target.value); setCost(""); }} autoFocus />
                </label>
                <p className="mt-2 text-xs text-muted-foreground">Installments {chosen.map((c) => c.installment).join(", ")} of {entry.installments} · originally {brl(original)}</p>
                <label className="mt-3 block">What is the new cost for them? (R$)
                  <input className={inputClass + " mt-1"} inputMode="decimal" value={cost} onChange={(event) => setCost(event.target.value)} placeholder={formatReaisInput(original)} />
                </label>
                {valid && typed !== null && <p className="mt-3 text-muted-foreground">You'll pay {brl(typed)} on the bill due {fmtShortDate(billForPurchase(card, today).dueDate)}{typed < original ? `, saving ${brl(Math.round((original - typed) * 100) / 100)}` : ""}.</p>}
                <div className="mt-4 flex gap-2">
                  <Button size="sm" disabled={!valid} onClick={() => { if (typed === null) return; onAdvance(entry.id, advanceLatest(entry, card, today, n, typed)); close(); }}>Confirm advance</Button>
                  <Button size="sm" variant="ghost" onClick={close}>Cancel</Button>
                </div>
              </div>
            )}
          </li>
          );
        })}
      </ul>
    </section>
  );
}

function SectionTitle({ eyebrow, title, description }: { eyebrow: string; title: string; description: string }) {
  return (
    <div>
      <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-primary">{eyebrow}</p>
      <h2 className="mt-1 font-display text-3xl">{title}</h2>
      <p className="mt-2 text-sm text-muted-foreground">{description}</p>
    </div>
  );
}

function ExpenseForm({ cards, today, onAdd, onAddCard }: { cards: CreditCard[]; today: string; onAdd: (entry: Entry) => void; onAddCard: (card: CreditCard) => CreditCard }) {
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState("");
  const [recurring, setRecurring] = useState(true);
  const [frequency, setFrequency] = useState<Exclude<Frequency, "once">>("monthly");
  const [endDate, setEndDate] = useState("");
  const [method, setMethod] = useState("pix");
  const [split, setSplit] = useState(false);
  const [installments, setInstallments] = useState("2");
  const [newNickname, setNewNickname] = useState("");
  const [newClosingDay, setNewClosingDay] = useState("");
  const [newDueDay, setNewDueDay] = useState("");
  const [added, setAdded] = useState("");
  const isCard = method === "new-card" || cards.some((card) => card.id === method);
  const numericAmount = parseReais(amount) ?? 0;
  const installmentCount = Math.max(2, Number.parseInt(installments) || 2);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const paymentDate = date || today;
    if (!name.trim() || numericAmount <= 0 || !paymentDate) return;

    let cardId = method;
    if (method === "new-card") {
      const closingDay = Number(newClosingDay);
      const dueDay = Number(newDueDay);
      if (!newNickname.trim() || closingDay < 1 || closingDay > 31 || dueDay < 1 || dueDay > 31) return;
      cardId = onAddCard({ id: crypto.randomUUID(), nickname: newNickname.trim(), closingDay, dueDay }).id;
      setMethod(cardId);
      setNewNickname(""); setNewClosingDay(""); setNewDueDay("");
    }

    const entry: Entry = {
      id: crypto.randomUUID(),
      kind: "expense",
      name: name.trim(),
      amount: numericAmount,
      date: paymentDate,
      frequency: recurring ? frequency : "once",
      paymentMethod: isCard ? "card" : method as "pix" | "cash",
      ...(recurring && endDate ? { endDate } : {}),
      ...(isCard ? { cardId, installments: split ? installmentCount : 1 } : {}),
    };
    onAdd(entry);
    setAdded(`${entry.name} was added to your costs.`);
    setName(""); setAmount(""); setEndDate(""); setSplit(false); setInstallments("2");
  };

  return (
    <section id="add-expense" className="rounded-2xl border bg-card p-6 shadow-soft sm:p-7">
      <SectionTitle eyebrow="New cost" title="Add an expense" description="Choose how it repeats and how you pay it." />
      <form className="mt-6 grid gap-4" onSubmit={submit}>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">Expense name
            <input className={inputClass} placeholder="e.g. Netflix or new sofa" value={name} onChange={(event) => { setName(event.target.value); setAdded(""); }} required />
          </label>
          <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">Total amount
            <input className={inputClass} inputMode="decimal" placeholder="R$ 0,00" value={amount} onChange={(event) => setAmount(event.target.value)} required />
          </label>
        </div>

        <label className={`flex cursor-pointer items-center justify-between rounded-xl border p-4 transition ${recurring ? "bg-accent" : "bg-background"}`}>
          <span className="flex items-center gap-3">
            <Repeat className="h-5 w-5 text-primary" />
            <span><span className="block text-sm font-medium">Recurring cost</span><span className="block text-xs text-muted-foreground">Repeats on the same schedule</span></span>
          </span>
          <input type="checkbox" className="h-5 w-5 accent-primary" checked={recurring} onChange={(event) => setRecurring(event.target.checked)} />
        </label>

        <div className={`grid gap-4 ${recurring ? "sm:grid-cols-2" : ""}`}>
          <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
            {recurring ? "First payment date" : isCard ? "Purchase date" : "Payment date"}
            <input className={inputClass} type="date" value={date || today} onChange={(event) => setDate(event.target.value)} required />
          </label>
          {recurring && (
            <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">Repeats
              <select className={inputClass} value={frequency} onChange={(event) => setFrequency(event.target.value as Exclude<Frequency, "once">)}>
                <option value="weekly">Weekly</option><option value="biweekly">Every 2 weeks</option><option value="monthly">Monthly</option>
              </select>
            </label>
          )}
        </div>

        {recurring && (
          <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">Last payment <span className="font-normal">(optional)</span>
            <input className={inputClass} type="date" min={date || today} value={endDate} onChange={(event) => setEndDate(event.target.value)} />
          </label>
        )}

        <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">Method of payment
          <select className={inputClass} value={method} onChange={(event) => { setMethod(event.target.value); setSplit(false); }}>
            <option value="pix">Pix</option>
            <option value="cash">Cash</option>
            {cards.length > 0 && <optgroup label="Credit cards">{cards.map((card) => <option key={card.id} value={card.id}>{card.nickname}</option>)}</optgroup>}
            <option value="new-card">＋ Add a new credit card…</option>
          </select>
        </label>

        {method === "new-card" && (
          <div className="grid gap-3 rounded-xl border bg-muted p-4">
            <p className="text-sm font-medium">New credit card</p>
            <label className="grid gap-1.5 text-xs text-muted-foreground">Card nickname
              <input className={inputClass} placeholder="e.g. Nubank" value={newNickname} onChange={(event) => setNewNickname(event.target.value)} required />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="grid gap-1.5 text-xs text-muted-foreground">Bill closes on day
                <input className={inputClass} type="number" min="1" max="31" placeholder="20" value={newClosingDay} onChange={(event) => setNewClosingDay(event.target.value)} required />
              </label>
              <label className="grid gap-1.5 text-xs text-muted-foreground">Payment due on day
                <input className={inputClass} type="number" min="1" max="31" placeholder="28" value={newDueDay} onChange={(event) => setNewDueDay(event.target.value)} required />
              </label>
            </div>
          </div>
        )}

        {isCard && (
          <div className="rounded-xl border bg-background p-4">
            <label className="flex cursor-pointer items-center justify-between">
              <span className="flex items-center gap-3"><Layers className="h-5 w-5 text-primary" /><span className="text-sm font-medium">Split this payment</span></span>
              <input type="checkbox" className="h-5 w-5 accent-primary" checked={split} onChange={(event) => setSplit(event.target.checked)} />
            </label>
            {split && (
              <div className="mt-4 grid grid-cols-2 items-end gap-3">
                <label className="grid gap-1.5 text-xs text-muted-foreground">Number of months
                  <input className={inputClass} type="number" min="2" max="36" value={installments} onChange={(event) => setInstallments(event.target.value)} required />
                </label>
                <p className="rounded-lg bg-muted px-3 py-2.5 text-sm font-medium">{brl(numericAmount / installmentCount)} <span className="text-xs text-muted-foreground">/ month</span></p>
              </div>
            )}
            {split && recurring && <p className="mt-3 text-xs text-muted-foreground">Each recurring charge will use this installment plan.</p>}
          </div>
        )}

        <p className="text-xs text-muted-foreground">{MONEY_HELP}</p>
        {amount.trim() && parseReais(amount) === null && <p role="alert" className="text-sm text-destructive">Enter a valid amount before adding this expense.</p>}
        <Button type="submit" disabled={numericAmount <= 0} className="mt-1 w-full" size="lg"><Plus className="h-4 w-4" /> Add expense</Button>
        {added && <p role="status" className="text-center text-sm text-primary">{added}</p>}
      </form>
    </section>
  );
}

function CardManager({ cards, onAdd, onRemove }: { cards: CreditCard[]; onAdd: (card: CreditCard) => void; onRemove: (id: string) => void }) {
  const [nickname, setNickname] = useState("");
  const [closingDay, setClosingDay] = useState("");
  const [dueDay, setDueDay] = useState("");

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!nickname.trim()) return;
    onAdd({ id: crypto.randomUUID(), nickname: nickname.trim(), closingDay: Number(closingDay), dueDay: Number(dueDay) });
    setNickname(""); setClosingDay(""); setDueDay("");
  };

  return (
    <section className="rounded-2xl border bg-card p-6 sm:p-7">
      <SectionTitle eyebrow="Your wallets" title="Credit cards" description="Only a nickname and billing days — never card numbers." />
      <form className="mt-6 grid gap-3" onSubmit={submit}>
        <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">Card nickname
          <input className={inputClass} placeholder="e.g. Nubank, Inter, Visa" value={nickname} onChange={(event) => setNickname(event.target.value)} required />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">Bill closes on day
            <input className={inputClass} type="number" min="1" max="31" placeholder="20" value={closingDay} onChange={(event) => setClosingDay(event.target.value)} required />
          </label>
          <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">Payment due on day
            <input className={inputClass} type="number" min="1" max="31" placeholder="28" value={dueDay} onChange={(event) => setDueDay(event.target.value)} required />
          </label>
        </div>
        <Button type="submit" variant="secondary" className="w-full"><Plus className="h-4 w-4" /> Add credit card</Button>
      </form>
      <div className="mt-6 border-t pt-4">
        {!cards.length ? <p className="py-3 text-sm text-muted-foreground">No cards yet. Add one here or from the payment-method dropdown.</p> : (
          <ul className="divide-y">
            {cards.map((card, index) => (
              <li key={card.id} className="flex items-center gap-3 py-3">
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${index % 2 ? "bg-accent text-accent-foreground" : "bg-secondary text-secondary-foreground"}`}><CreditCardIcon className="h-5 w-5" /></span>
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{card.nickname}</p><p className="text-xs text-muted-foreground">Closes day {card.closingDay} · Due day {card.dueDay}</p></div>
                <Button variant="ghost" size="icon" aria-label={`Remove ${card.nickname}`} onClick={() => onRemove(card.id)}><Trash2 className="h-4 w-4" /></Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function RecurringCosts({ entries, cards, today, onRemove, onUpdateAmount }: { entries: Entry[]; cards: CreditCard[]; today: string; onRemove: (id: string) => void; onUpdateAmount: (id: string) => void }) {
  return (
    <section className="mt-8 rounded-2xl border bg-card p-6 sm:p-7">
      <SectionTitle eyebrow="On repeat" title="Recurring costs" description="Your subscriptions and regular bills, normalized to a monthly average." />
      {!entries.length ? <EmptyState icon={<Repeat className="h-6 w-6" />} text="No recurring costs yet. Tick “Recurring cost” when adding an expense." /> : (
        <ul className="mt-6 divide-y">
          {entries.map((entry) => {
            const card = cards.find((item) => item.id === entry.cardId);
            const next = entry.paymentMethod === "card" && card && today
              ? cardCharges(entry, card, today, "9999-12-31")[0]?.dueDate
              : today ? occurrences(entry, today, "9999-12-31")[0]?.date : undefined;
            return (
              <li key={entry.id} className="grid gap-4 py-5 md:grid-cols-[1fr_auto_auto] md:items-center">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted text-primary">{entry.paymentMethod === "card" ? <CreditCardIcon className="h-5 w-5" /> : entry.paymentMethod === "cash" ? <Banknote className="h-5 w-5" /> : <Repeat className="h-5 w-5" />}</span>
                  <div className="min-w-0">
                    <p className="font-medium">{entry.name}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{freqLabel[entry.frequency]} · {methodLabel(entry, cards)}{entry.endDate ? ` · Ends ${fmtDate(entry.endDate)}` : ""}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{next ? `${entry.paymentMethod === "card" ? "Next card bill" : "Next payment"}: ${fmtShortDate(next)}` : "No future payments"}</p>
                  </div>
                </div>
                <div className="md:text-right">
                  <p className="font-mono text-lg">{brl(entry.amount)}</p>
                  <p className="text-xs text-muted-foreground">≈ {brl(monthlyEquivalent(entry))} / month</p>
                </div>
                <div className="flex gap-1 md:justify-end">
                  <Button variant="ghost" size="sm" onClick={() => onUpdateAmount(entry.id)}><Pencil className="h-4 w-4" /> Edit amount</Button>
                  <Button variant="ghost" size="icon" aria-label={`Remove ${entry.name}`} onClick={() => onRemove(entry.id)}><Trash2 className="h-4 w-4" /></Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function CreditCardCosts({ entries, cards, today, month, onMonthChange }: { entries: Entry[]; cards: CreditCard[]; today: string; month: string; onMonthChange: (month: string) => void }) {
  const range = useMemo(() => monthRange(month), [month]);
  const [filter, setFilter] = useState("all");
  const perCard = cards.map((card) => {
    const charges = chargesForCard(entries, card, range.from, range.to);
    return { card, charges, total: charges.reduce((sum, charge) => sum + charge.amount, 0) };
  });
  const grandTotal = perCard.reduce((sum, item) => sum + item.total, 0);
  const selected = perCard.find((item) => item.card.id === filter);
  const shown = selected ? [selected] : perCard;
  const charges = shown.flatMap((item) => item.charges.map((charge) => ({ ...charge, card: item.card }))).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const total = selected ? selected.total : grandTotal;
  const nextBill = selected ? billForPurchase(selected.card, today) : null;
  return (
    <section>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <SectionTitle eyebrow="By billing cycle" title="Costs per credit card" description="See all cards together or pick one. Charges appear in the month the bill is due." />
        <div className="flex items-center gap-2 self-start rounded-full border bg-card p-1 sm:self-auto">
          <Button variant="ghost" size="icon" aria-label="Previous month" onClick={() => onMonthChange(shiftMonth(month, -1))}><ChevronLeft className="h-4 w-4" /></Button>
          <span className="min-w-36 text-center text-sm font-medium">{monthName(month)}</span>
          <Button variant="ghost" size="icon" aria-label="Next month" onClick={() => onMonthChange(shiftMonth(month, 1))}><ChevronRight className="h-4 w-4" /></Button>
        </div>
      </div>
      {!cards.length ? <div className="mt-6 rounded-2xl border bg-card"><EmptyState icon={<CreditCardIcon className="h-6 w-6" />} text="Add a credit card below to see its monthly bill here." /></div> : (
        <>
          <div className="mt-6 flex flex-wrap gap-2">
            {[{ id: "all", label: "All cards" }, ...cards.map((card) => ({ id: card.id, label: card.nickname }))].map((option) => (
              <button key={option.id} onClick={() => setFilter(option.id)} aria-pressed={filter === option.id} className={`rounded-full border px-4 py-1.5 text-sm transition ${filter === option.id ? "bg-foreground text-background" : "bg-card text-muted-foreground hover:text-foreground"}`}>{option.label}</button>
            ))}
          </div>
          <article className="mt-5 overflow-hidden rounded-2xl border bg-card">
            <header className="bg-primary p-6 text-primary-foreground">
              <p className="text-xs uppercase tracking-[0.18em] text-primary-foreground/70">{selected ? selected.card.nickname : "All cards"} · {monthName(month)} bill</p>
              <p className="mt-1 font-display text-4xl">{brl(total)}</p>
              {selected && nextBill ? (
                <p className="mt-3 text-xs text-primary-foreground/70">Closes day {selected.card.closingDay} · Due day {selected.card.dueDay} · Next closing {fmtShortDate(nextBill.closingDate)} · Next due {fmtShortDate(nextBill.dueDate)}</p>
              ) : (
                <div className="mt-5 grid gap-2">
                  {perCard.map((item) => (
                    <div key={item.card.id} className="grid grid-cols-[7rem_1fr_auto] items-center gap-3 text-xs">
                      <span className="truncate">{item.card.nickname}</span>
                      <span className="h-2 overflow-hidden rounded-full bg-primary-foreground/20"><span className="block h-full rounded-full bg-primary-foreground" style={{ width: `${grandTotal ? (item.total / grandTotal) * 100 : 0}%` }} /></span>
                      <span className="font-mono">{brl(item.total)}</span>
                    </div>
                  ))}
                </div>
              )}
            </header>
            <div className="p-5">
              {!charges.length ? <p className="py-5 text-center text-sm text-muted-foreground">No charges in this bill.</p> : (
                <ul className="divide-y">
                  {charges.map((charge) => (
                    <li key={`${charge.card.id}-${charge.entryId}-${charge.purchaseDate}-${charge.installment}`} className="flex items-start justify-between gap-4 py-3">
                      <div>
                        <p className="text-sm font-medium">{charge.name}</p>
                        <p className="mt-1 text-xs text-muted-foreground">{selected ? "" : `${charge.card.nickname} · `}Due {fmtShortDate(charge.dueDate)} · Purchased {fmtShortDate(charge.purchaseDate)}</p>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {charge.installments > 1 && <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] text-muted-foreground">Installment {charge.installment} of {charge.installments}</span>}
                          {charge.advanced && <span className="rounded-full bg-accent px-2 py-0.5 text-[10px] text-accent-foreground">Paid early{charge.advanced.discount ? ` · ${brl(charge.advanced.discount)} off` : ""}</span>}
                          {charge.recurring && <span className="rounded-full bg-accent px-2 py-0.5 text-[10px] text-accent-foreground">Recurring</span>}
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-sm">{brl(charge.amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </article>
        </>
      )}
    </section>
  );
}


const SALARY_KEY = "saldo-salary";

function SalarySection({ entries, cards, today }: { entries: Entry[]; cards: CreditCard[]; today: string }) {
  const [salary, setSalary] = useState("");
  const [month, setMonth] = useState(today.slice(0, 7));
  useEffect(() => { setSalary(migrateStoredMoney(localStorage.getItem(SALARY_KEY) ?? "")); }, []);
  const saveSalary = (value: string) => { setSalary(value); if (parseReais(value) !== null) localStorage.setItem(SALARY_KEY, value); };
  const pay = parseReais(salary) ?? 0;
  const range = monthRange(month);
  const flow = cashFlow(entries.filter((e) => e.kind !== "income"), cards, range.from, range.to);
  const left = Math.round((pay - flow.costs - flow.savings) * 100) / 100;

  return (
    <section className="mt-8 rounded-2xl border bg-card p-6 sm:p-7">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <SectionTitle eyebrow="Left over" title="What’s left from your salary" description="Your monthly salary minus that month’s costs, card bills and savings." />
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}><ChevronLeft className="h-4 w-4" /></Button>
          <span className="w-36 text-center text-sm font-medium">{monthName(month)}</span>
          <Button variant="outline" size="icon" aria-label="Next month" onClick={() => setMonth(shiftMonth(month, 1))}><ChevronRight className="h-4 w-4" /></Button>
        </div>
      </div>
      <label className="mt-6 grid max-w-xs gap-1.5 text-xs font-medium text-muted-foreground">Monthly salary (valid amounts saved automatically)
        <input className={inputClass} inputMode="decimal" placeholder="R$ 0,00" value={salary} onChange={(event) => saveSalary(event.target.value)} />
      </label>
      <p className="mt-2 text-xs text-muted-foreground">{MONEY_HELP}</p>
      {salary.trim() && parseReais(salary) === null && <p role="alert" className="text-sm text-destructive">Invalid salary. Your last valid saved amount has not changed.</p>}
      <dl className="mt-6 grid gap-2 font-mono text-sm">
        <div className="flex justify-between"><dt className="text-muted-foreground">Salary</dt><dd className="text-income">+ {brl(pay)}</dd></div>
        <div className="flex justify-between"><dt className="text-muted-foreground">Card bills & costs</dt><dd className="text-expense">− {brl(flow.costs)}</dd></div>
        <div className="flex justify-between"><dt className="text-muted-foreground">Savings</dt><dd className="text-expense">− {brl(flow.savings)}</dd></div>
        <div className="mt-2 flex items-end justify-between border-t pt-3"><dt className="font-sans font-medium">Left over</dt><dd className={`font-display text-4xl ${left < 0 ? "text-expense" : "text-foreground"}`}>{brl(left)}</dd></div>
      </dl>
    </section>
  );
}

type PaymentProps = { paid: PaidStatements; onPaid: (card: CreditCard, due: string) => void; onUndo: (card: CreditCard, due: string) => void };

function CardSavings({ entries, cards, today, saved, onSave, paid, onPaid, onUndo, plans, onPlanSave }: { entries: Entry[]; cards: CreditCard[]; today: string; saved: Record<string, number>; onSave: (id: string, value: number) => void; plans: CardFundingPlans; onPlanSave: (id: string, plan: CardFundingPlan | null) => void } & PaymentProps) {
  const [open, setOpen] = useState("");
  if (!cards.length) return null;
  return (
    <section className="mb-10">
      <SectionTitle eyebrow="Credit card savings" title="Money set aside for your bills" description="Each card has a goal equal to its next statement. Money you've saved covers the next bill first, then the ones after it." />
      <div className="grid gap-4 md:grid-cols-2">
        {cards.map((card) => {
          const have = saved[card.id] ?? 0;
          const list = statementSavings(entries, card, today, have, 12, Object.keys(paid[card.id] ?? {}));
          const next = list[0];
          const owed = list.reduce((s, x) => s + x.total, 0);
          const owedLeft = list.reduce((s, x) => s + x.left, 0);
          const pct = next && next.total > 0 ? Math.min(100, (next.saved / next.total) * 100) : 100;
          return (
            <article key={card.id} className="rounded-2xl border bg-card p-5">
              <p className="font-display text-lg">{card.nickname} next statement payment</p>
              {next && <p className="text-xs text-muted-foreground">Due {fmtShortDate(next.due)}</p>}
              <div className="mt-4 grid grid-cols-3 gap-2 text-sm">
                <div><p className="text-xs text-muted-foreground">Statement</p><p className="font-mono">{brl(next?.total ?? 0)}</p></div>
                <div><p className="text-xs text-muted-foreground">Saved</p><p className="font-mono text-income">{brl(next?.saved ?? 0)}</p></div>
                <div><p className="text-xs text-muted-foreground">Still to save</p><p className="font-mono text-expense">{brl(next?.left ?? 0)}</p></div>
              </div>
              <div className="mt-3 h-2 rounded-full bg-muted"><div className="h-2 rounded-full bg-primary" style={{ width: `${pct}%` }} /></div>
              <SavedAmountForm key={have} have={have} onSave={(v) => onSave(card.id, v)} />
              {next && <StatementSavingsPlanner key={next.due} total={next.total} saved={have} today={today} due={next.due} plan={plans[card.id]} onSave={(plan) => onPlanSave(card.id, plan)} />}
              {next && <StatementPaymentControls card={card} due={next.due} entries={entries} saved={have} paid={paid[card.id] ?? {}} onPaid={onPaid} onUndo={onUndo} />}
              <p className="mt-4 text-sm">Owed on the next 12 statements: <span className="font-mono">{brl(owed)}</span> · still to save <span className="font-mono text-expense">{brl(owedLeft)}</span></p>
              <button className="mt-2 text-xs text-primary underline" onClick={() => setOpen(open === card.id ? "" : card.id)}>{open === card.id ? "Hide" : "Show"} future statements</button>
              {open === card.id && (
                <ul className="mt-2 space-y-1 text-xs">
                  {list.map((x) => <li key={x.due} className="flex justify-between gap-3"><span className="text-muted-foreground">{fmtShortDate(x.due)}</span><span className="font-mono">{brl(x.total)} · to save {brl(x.left)}</span></li>)}
                </ul>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}

function SavedAmountForm({ have, onSave }: { have: number; onSave: (value: number) => void }) {
  const inputId = useId();
  const [value, setValue] = useState(formatReaisInput(have));
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const submit = (ev: React.FormEvent) => {
    ev.preventDefault();
    const raw = value.trim();
    const n = parseReais(raw);
    if (n === null) { setError(MONEY_HELP); return; }
    try { onSave(n); setDone(true); setError(""); }
    catch { setError("Could not save. Your saved balance has not changed."); }
  };
  return (
    <form className="mt-4" onSubmit={submit}>
      <label className="block text-xs text-muted-foreground" htmlFor={inputId}>Money I already have saved for this card</label>
      <div className="mt-1 flex gap-2">
        <Input id={inputId} inputMode="decimal" value={value} placeholder="0,00" onChange={(ev) => { setValue(ev.target.value); setDone(false); }} />
        <Button type="submit">Save</Button>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">{MONEY_HELP}</p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {done && <p className="mt-1 text-xs text-income">Saved: {brl(have)}</p>}
    </form>
  );
}

function SavingsSection({ entries, today, onAdd, onRemove }: { entries: Entry[]; today: string; onAdd: (entry: Entry) => void; onRemove: (id: string) => void }) {
  const [goal, setGoal] = useState("");
  const [target, setTarget] = useState("");
  const [start, setStart] = useState("");
  const [mode, setMode] = useState<"date" | "duration">("date");
  const [deadline, setDeadline] = useState("");
  const [count, setCount] = useState("6");
  const [unit, setUnit] = useState<DurationUnit>("months");
  const [added, setAdded] = useState("");
  const [hasSaved, setHasSaved] = useState(false);
  const [savedSoFar, setSavedSoFar] = useState("");
  const first = start || today;
  const amount = parseReais(target) ?? 0;
  const already = hasSaved ? Math.min(amount, parseReais(savedSoFar) ?? 0) : 0;
  const stillNeeded = Math.round((amount - already) * 100) / 100;
  const end = mode === "date" ? deadline : deadlineFromDuration(first, Number(count) || 1, unit);
  const moneyValid = parseReais(target) !== null && (!hasSaved || parseReais(savedSoFar) !== null);
  const options = moneyValid && end && amount > 0 ? savingsOptions(stillNeeded, first, end) : [];
  const plans = entries.map((entry) => ({ entry, progress: savingsProgress(entry, today) })).filter((p) => p.progress);

  const add = (option: (typeof options)[number]) => {
    const label = goal.trim() || "My goal";
    onAdd({ id: crypto.randomUUID(), kind: "expense", name: `Savings: ${label}`, amount: option.amount, date: first, frequency: option.frequency, endDate: option.lastDate, paymentMethod: "pix", savings: { target: amount, deadline: end, ...(already > 0 ? { alreadySaved: already } : {}) } });
    setAdded(`${label} plan added.`);
  };

  return (
    <div className="grid gap-8">
      <section className="rounded-2xl border bg-card p-6 sm:p-7">
        <SectionTitle eyebrow="Plan ahead" title="Savings" description="Pick a goal and we’ll show how much to put aside." />
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">What are you saving for?
            <input className={inputClass} placeholder="Wedding, car, travel…" value={goal} onChange={(event) => { setGoal(event.target.value); setAdded(""); }} />
          </label>
          <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">How much in total?
            <input className={inputClass} inputMode="decimal" placeholder="R$ 3.500,00" value={target} onChange={(event) => setTarget(event.target.value)} />
          </label>
          <div className="grid gap-1.5 text-xs font-medium text-muted-foreground md:col-span-2">
            <label className="flex items-center gap-2"><input type="checkbox" checked={hasSaved} onChange={(event) => setHasSaved(event.target.checked)} /> I already have some money saved for this goal</label>
            {hasSaved && <input className={inputClass} inputMode="decimal" aria-label="How much you already saved" placeholder="R$ 500,00" value={savedSoFar} onChange={(event) => setSavedSoFar(event.target.value)} />}
            {hasSaved && already > 0 && <p>Still needed: {brl(stillNeeded)}</p>}
          </div>
          <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">Start saving on
            <input className={inputClass} type="date" value={first} onChange={(event) => setStart(event.target.value)} />
          </label>
          <div className="grid gap-1.5 text-xs font-medium text-muted-foreground">
            <div className="flex gap-1">
              {(["date", "duration"] as const).map((m) => (
                <button key={m} type="button" onClick={() => setMode(m)} aria-pressed={mode === m} className={`rounded-full px-3 py-1 ${mode === m ? "bg-primary text-primary-foreground" : "bg-muted"}`}>{m === "date" ? "By a date" : "For how long"}</button>
              ))}
            </div>
            {mode === "date" ? (
              <input className={inputClass} type="date" aria-label="Date you want it by" min={first} value={deadline} onChange={(event) => setDeadline(event.target.value)} />
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <input className={inputClass} type="number" min="1" aria-label="How many" value={count} onChange={(event) => setCount(event.target.value)} />
                <select className={inputClass} aria-label="Unit" value={unit} onChange={(event) => setUnit(event.target.value as DurationUnit)}>
                  <option value="days">Days</option><option value="weeks">Weeks</option><option value="months">Months</option>
                </select>
              </div>
            )}
          </div>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">{MONEY_HELP}</p>
        {((target.trim() && parseReais(target) === null) || (hasSaved && savedSoFar.trim() && parseReais(savedSoFar) === null)) && <p role="alert" className="text-sm text-destructive">Enter valid amounts to calculate this savings plan.</p>}
        {end && mode === "duration" && <p className="mt-3 text-xs text-muted-foreground">You’ll reach it by {fmtDate(end)}.</p>}
        {options.length > 0 && (
          <div className="mt-6 grid gap-4 md:grid-cols-3">
            {options.map((option) => (
              <article key={option.frequency} className="rounded-xl border bg-background p-5">
                <p className="text-xs uppercase tracking-[0.15em] text-muted-foreground">{freqLabel[option.frequency]}</p>
                <p className="mt-2 font-display text-3xl">{brl(option.amount)}</p>
                <p className="mt-1 text-xs text-muted-foreground">{option.payments} payments · last {fmtShortDate(option.lastDate)}</p>
                <Button className="mt-4 w-full" variant="secondary" onClick={() => add(option)}><Plus className="h-4 w-4" /> Add to plan</Button>
              </article>
            ))}
          </div>
        )}
        {added && <p role="status" className="mt-4 text-sm text-primary">{added}</p>}
      </section>

      <section>
        <SectionTitle eyebrow="Progress" title="Your savings goals" description="Saved so far counts payments due up to today." />
        {!plans.length ? <div className="mt-6 rounded-2xl border bg-card"><EmptyState icon={<PiggyBank className="h-6 w-6" />} text="No savings goals yet." /></div> : (
          <div className="mt-6 grid gap-5 md:grid-cols-2">
            {plans.map(({ entry, progress: p }) => p && (
              <article key={entry.id} className="rounded-2xl border bg-card p-6">
                <div className="flex items-start justify-between gap-3">
                  <div><p className="font-display text-2xl">{p.name.replace(/^Savings: /, "")}</p><p className="mt-1 text-xs text-muted-foreground">{brl(p.target)} by {fmtDate(p.deadline)} · {brl(p.perPayment)} {freqLabel[p.frequency].toLowerCase()}</p></div>
                  <span className="rounded-full bg-muted px-2.5 py-1 text-[10px] text-muted-foreground">{p.done ? "Goal reached" : p.missed ? "Past your date" : "In progress"}</span>
                </div>
                <div className="mt-5 h-2.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${p.percent}%` }} /></div>
                <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                  <div><p className="text-xs text-muted-foreground">Saved</p><p className="font-mono text-income">{brl(p.saved)}</p></div>
                  <div><p className="text-xs text-muted-foreground">Left</p><p className="font-mono">{brl(p.left)}</p></div>
                </div>
                <div className="mt-4 flex items-center justify-between text-xs text-muted-foreground">
                  <span>{p.paidCount} of {p.totalPayments} payments{p.nextDate ? ` · next ${fmtShortDate(p.nextDate)}` : ""}</span>
                  <Button variant="ghost" size="icon" aria-label={`Remove ${p.name}`} onClick={() => onRemove(entry.id)}><Trash2 className="h-4 w-4" /></Button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function UpcomingPayments({ entries, cards, payments }: { entries: Entry[]; cards: CreditCard[]; payments: ReturnType<typeof paymentSchedule> }) {
  return (
    <section className="mt-10 rounded-2xl border bg-card p-6 sm:p-7">
      <SectionTitle eyebrow="Next six months" title="Upcoming payments" description="Card due dates and direct Pix or cash payments together." />
      {!payments.length ? <EmptyState icon={<Calendar className="h-6 w-6" />} text="Nothing scheduled for the next six months." /> : (
        <ul className="mt-6 divide-y">
          {payments.map((payment, index) => {
            const entry = entries.find((item) => item.id === payment.entryId);
            return (
              <li key={`${payment.entryId}-${payment.date}-${payment.installment ?? 0}-${index}`} className="flex items-center gap-3 py-4">
                <time className="w-24 shrink-0 text-xs text-muted-foreground">{fmtShortDate(payment.date)}</time>
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{payment.name}</p><p className="mt-1 text-xs text-muted-foreground">{entry ? methodLabel(entry, cards) : "Payment"}{payment.installments && payment.installments > 1 ? ` · ${payment.installment}/${payment.installments}` : ""}</p></div>
                <span className="font-mono text-sm text-expense">−{brl(payment.amount)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function EmptyState({ icon, text }: { icon: React.ReactNode; text: string }) {
  return <div className="mt-6 flex flex-col items-center rounded-xl border border-dashed bg-background px-6 py-10 text-center"><span className="mb-3 text-muted-foreground">{icon}</span><p className="max-w-md text-sm text-muted-foreground">{text}</p></div>;
}
