import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Banknote,
  Calendar,
  ChevronLeft,
  ChevronRight,
  CreditCard as CreditCardIcon,
  Layers,
  Pencil,
  Plus,
  Receipt,
  Repeat,
  Trash2,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { brl, fromISO, occurrences, toISO, type Entry, type Frequency } from "@/lib/finance";
import {
  billForPurchase,
  cardCharges,
  chargesForCard,
  monthlyEquivalent,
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
        setEntries(legacy.filter((entry) => entry.kind === "expense").map((entry) => ({ ...entry, paymentMethod: entry.paymentMethod ?? "pix" })));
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

  const recurring = entries.filter((entry) => entry.frequency !== "once");
  const recurringMonthly = recurring.reduce((sum, entry) => sum + monthlyEquivalent(entry), 0);
  const currentMonth = today.slice(0, 7);
  const currentRange = currentMonth ? monthRange(currentMonth) : null;
  const currentCardTotal = currentRange
    ? cards.reduce((sum, card) => sum + chargesForCard(entries, card, currentRange.from, currentRange.to).reduce((total, charge) => total + charge.amount, 0), 0)
    : 0;
  const next30 = today ? paymentSchedule(entries, cards, today, addDays(today, 29)) : [];
  const upcoming = today ? paymentSchedule(entries, cards, today, addDays(today, 179)) : [];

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
  const updateAmount = (id: string) => {
    const entry = entries.find((item) => item.id === id);
    if (!entry) return;
    const value = window.prompt(`New recurring amount for ${entry.name} (R$)`, String(entry.amount).replace(".", ","));
    if (value === null) return;
    const amount = Number.parseFloat(value.replace(",", "."));
    if (!Number.isFinite(amount) || amount <= 0) return;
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

        <header className="grid gap-6 py-10 md:grid-cols-[1fr_auto] md:items-end lg:py-14">
          <div className="max-w-3xl">
            <p className="mb-3 font-mono text-xs uppercase tracking-[0.25em] text-primary">Your monthly rhythm</p>
            <h1 className="font-display text-4xl leading-tight text-foreground sm:text-5xl lg:text-6xl">Know what’s coming.<br />Every month.</h1>
            <p className="mt-4 max-w-2xl text-base leading-relaxed text-muted-foreground">Recurring costs, card bills and installments in one clear view — all in Brazilian reais.</p>
          </div>
          <a href="#add-expense" className="inline-flex w-fit items-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-medium text-primary-foreground shadow-soft transition hover:opacity-90">
            Add a cost <ArrowRight className="h-4 w-4" />
          </a>
        </header>

        <section aria-label="Cost overview" className="grid gap-4 md:grid-cols-3">
          <OverviewCard icon={<Repeat className="h-5 w-5" />} label="Monthly recurring" value={recurringMonthly} note={`${recurring.length} active recurring ${recurring.length === 1 ? "cost" : "costs"}`} featured />
          <OverviewCard icon={<CreditCardIcon className="h-5 w-5" />} label={`Cards · ${currentMonth ? monthName(currentMonth) : "This month"}`} value={currentCardTotal} note={`${cards.length} ${cards.length === 1 ? "card" : "cards"} being tracked`} />
          <OverviewCard icon={<Receipt className="h-5 w-5" />} label="Due in the next 30 days" value={next30.reduce((sum, payment) => sum + payment.amount, 0)} note={`${next30.length} scheduled ${next30.length === 1 ? "payment" : "payments"}`} />
        </section>

        <div className="mt-8 grid items-start gap-6 lg:grid-cols-[1.15fr_0.85fr]">
          <ExpenseForm cards={cards} today={today} onAdd={addEntry} onAddCard={addCard} />
          <CardManager cards={cards} onAdd={addCard} onRemove={removeCard} />
        </div>

        <RecurringCosts entries={recurring} cards={cards} today={today} onRemove={removeEntry} onUpdateAmount={updateAmount} />
        {today && selectedMonth && <CreditCardCosts entries={entries} cards={cards} today={today} month={selectedMonth} onMonthChange={setSelectedMonth} />}
        <UpcomingPayments entries={entries} cards={cards} payments={upcoming} />

        <footer className="mt-10 flex flex-col gap-2 border-t py-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>Your costs are saved on this device.</p>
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
  const numericAmount = Number.parseFloat(amount.replace(",", ".")) || 0;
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

        <Button type="submit" className="mt-1 w-full" size="lg"><Plus className="h-4 w-4" /> Add expense</Button>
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
    <section className="mt-10 rounded-2xl border bg-card p-6 sm:p-7">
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
  return (
    <section className="mt-10">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <SectionTitle eyebrow="By billing cycle" title="Costs per credit card" description="Each purchase and installment appears in the month its bill is due." />
        <div className="flex items-center gap-2 self-start rounded-full border bg-card p-1 sm:self-auto">
          <Button variant="ghost" size="icon" aria-label="Previous month" onClick={() => onMonthChange(shiftMonth(month, -1))}><ChevronLeft className="h-4 w-4" /></Button>
          <span className="min-w-36 text-center text-sm font-medium">{monthName(month)}</span>
          <Button variant="ghost" size="icon" aria-label="Next month" onClick={() => onMonthChange(shiftMonth(month, 1))}><ChevronRight className="h-4 w-4" /></Button>
        </div>
      </div>
      {!cards.length ? <div className="mt-6 rounded-2xl border bg-card"><EmptyState icon={<CreditCardIcon className="h-6 w-6" />} text="Add a credit card to see its monthly bill here." /></div> : (
        <div className="mt-6 grid items-start gap-5 lg:grid-cols-2">
          {cards.map((card) => {
            const charges = chargesForCard(entries, card, range.from, range.to);
            const total = charges.reduce((sum, charge) => sum + charge.amount, 0);
            const nextBill = billForPurchase(card, today);
            return (
              <article key={card.id} className="overflow-hidden rounded-2xl border bg-card">
                <header className="bg-primary p-6 text-primary-foreground">
                  <div className="flex items-start justify-between gap-4">
                    <div><p className="font-display text-2xl">{card.nickname}</p><p className="mt-1 text-xs text-primary-foreground/70">Closes day {card.closingDay} · Payment due day {card.dueDay}</p></div>
                    <CreditCardIcon className="h-7 w-7 text-primary-foreground/70" />
                  </div>
                  <p className="mt-7 text-xs uppercase tracking-[0.18em] text-primary-foreground/70">{monthName(month)} bill</p>
                  <p className="mt-1 font-display text-4xl">{brl(total)}</p>
                  <p className="mt-3 text-xs text-primary-foreground/70">Next closing: {fmtShortDate(nextBill.closingDate)} · Next due: {fmtShortDate(nextBill.dueDate)}</p>
                </header>
                <div className="p-5">
                  {!charges.length ? <p className="py-5 text-center text-sm text-muted-foreground">No charges in this bill.</p> : (
                    <ul className="divide-y">
                      {charges.map((charge) => (
                        <li key={`${charge.entryId}-${charge.purchaseDate}-${charge.installment}`} className="flex items-start justify-between gap-4 py-3">
                          <div>
                            <p className="text-sm font-medium">{charge.name}</p>
                            <p className="mt-1 text-xs text-muted-foreground">Due {fmtShortDate(charge.dueDate)} · Purchased {fmtShortDate(charge.purchaseDate)}</p>
                            <div className="mt-1.5 flex flex-wrap gap-1.5">
                              {charge.installments > 1 && <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] text-muted-foreground">Installment {charge.installment} of {charge.installments}</span>}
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
            );
          })}
        </div>
      )}
    </section>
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
