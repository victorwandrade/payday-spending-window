import { parseReais, formatReaisInput, MONEY_HELP } from "@/lib/money";
import { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { brl, fromISO, isSavingsEntry, type Entry, type Frequency } from "@/lib/finance";
import { monthlyEquivalent, type CreditCard } from "@/lib/cards";

const fmt = (d: string) => fromISO(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
const freq: Record<Frequency, string> = { once: "One-time", weekly: "Weekly", biweekly: "Every 2 weeks", monthly: "Monthly" };

/** Applies edited fields; changing the amount, date or schedule drops old per-date amount changes and early payments. */
export function applyEdit(entry: Entry, patch: Partial<Entry>): Entry {
  const next: Entry = { ...entry, ...patch };
  if (next.frequency === "once") delete next.endDate;
  if (next.paymentMethod !== "card") { delete next.cardId; delete next.installments; delete next.advances; }
  if (patch.date !== undefined && patch.date !== entry.date) { delete next.overrides; delete next.advances; }
  if (patch.amount !== undefined && patch.amount !== entry.amount) delete next.overrides;
  if ((next.installments ?? 1) !== (entry.installments ?? 1)) delete next.advances;
  return next;
}

export function CostList({ entries, cards, onSave, onRemove }: { entries: Entry[]; cards: CreditCard[]; onSave: (entry: Entry) => void; onRemove: (id: string) => void }) {
  const [filter, setFilter] = useState<"all" | "recurring" | "once">("all");
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const costs = entries.filter((e) => e.kind === "expense" && !isSavingsEntry(e))
    .filter((e) => filter === "all" || (filter === "once" ? e.frequency === "once" : e.frequency !== "once"))
    .sort((a, b) => b.date.localeCompare(a.date));
  const method = (e: Entry) => e.paymentMethod === "card" ? (cards.find((c) => c.id === e.cardId)?.nickname ?? "Card") + ((e.installments ?? 1) > 1 ? ` · ${e.installments}x` : "") : e.paymentMethod === "cash" ? "Cash" : "Pix";

  return (
    <section className="mt-8 rounded-2xl border bg-card p-6 sm:p-7">
      <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-primary">Edit or delete</p>
      <h2 className="mt-1 font-display text-3xl">All costs</h2>
      <div className="mt-4 flex flex-wrap gap-2">
        {(["all", "recurring", "once"] as const).map((f) => (
          <button key={f} type="button" onClick={() => setFilter(f)} className={`rounded-full px-4 py-1.5 text-sm ${filter === f ? "bg-primary text-primary-foreground" : "border"}`}>{f === "all" ? "All" : f === "recurring" ? "Recurring" : "One-time"}</button>
        ))}
      </div>
      {!costs.length ? <p className="mt-6 text-sm text-muted-foreground">No costs here yet.</p> : (
        <ul className="mt-4 divide-y">
          {costs.map((e) => (
            <li key={e.id} className="py-4">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                <div className="min-w-0">
                  <p className="truncate font-medium">{e.name}</p>
                  <p className="text-xs text-muted-foreground">{freq[e.frequency]} · {method(e)} · {e.frequency === "once" ? fmt(e.date) : `From ${fmt(e.date)}`}{e.endDate ? ` · Ends ${fmt(e.endDate)}` : ""}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <div className="mr-2 text-right"><p className="font-mono">{brl(e.amount)}</p>{e.frequency !== "once" && <p className="text-xs text-muted-foreground">≈ {brl(monthlyEquivalent(e))}/month</p>}</div>
                  <Button variant="ghost" size="icon" aria-label={`Edit ${e.name}`} onClick={() => { setEditing(editing === e.id ? null : e.id); setDeleting(null); }}><Pencil className="h-4 w-4" /></Button>
                  <Button variant="ghost" size="icon" aria-label={`Delete ${e.name}`} onClick={() => { setDeleting(e.id); setEditing(null); }}><Trash2 className="h-4 w-4" /></Button>
                </div>
              </div>
              {deleting === e.id && (
                <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-expense/40 p-3 text-sm">
                  <span>Delete “{e.name}”? All its payments will be removed.</span>
                  <Button size="sm" variant="destructive" onClick={() => { onRemove(e.id); setDeleting(null); }}>Yes, delete</Button>
                  <Button size="sm" variant="ghost" onClick={() => setDeleting(null)}>Cancel</Button>
                </div>
              )}
              {editing === e.id && <EditForm entry={e} cards={cards} onCancel={() => setEditing(null)} onSave={(n) => { onSave(n); setEditing(null); }} />}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function EditForm({ entry, cards, onSave, onCancel }: { entry: Entry; cards: CreditCard[]; onSave: (e: Entry) => void; onCancel: () => void }) {
  const [name, setName] = useState(entry.name);
  const [amount, setAmount] = useState(formatReaisInput(entry.amount));
  const [date, setDate] = useState(entry.date);
  const [frequency, setFrequency] = useState<Frequency>(entry.frequency);
  const [endDate, setEndDate] = useState(entry.endDate ?? "");
  const [pay, setPay] = useState(entry.paymentMethod === "card" && entry.cardId ? entry.cardId : entry.paymentMethod ?? "pix");
  const [installments, setInstallments] = useState(String(entry.installments ?? 1));
  const value = parseReais(amount);
  const isCard = pay !== "pix" && pay !== "cash";
  const valid = name.trim() && value !== null && value > 0 && date && (!endDate || endDate >= date);
  const label = "text-xs text-muted-foreground";
  const sel = "h-9 w-full rounded-md border bg-background px-2 text-sm";
  const save = () => {
    if (!valid || value === null) return;
    onSave(applyEdit(entry, {
      name: name.trim(), amount: Math.round(value * 100) / 100, date, frequency,
      endDate: frequency !== "once" && endDate ? endDate : undefined,
      paymentMethod: isCard ? "card" : (pay as "pix" | "cash"),
      ...(isCard ? { cardId: pay, installments: frequency === "once" ? Math.max(1, Math.floor(Number(installments) || 1)) : 1 } : {}),
    }));
  };
  return (
    <div className="mt-3 grid gap-3 rounded-xl border bg-muted/30 p-4 sm:grid-cols-2">
      <label className="space-y-1"><span className={label}>Name</span><Input value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label className="space-y-1"><span className={label}>Amount (R$)</span><Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
      <label className="space-y-1"><span className={label}>{frequency === "once" ? "Date" : "First payment"}</span><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
      <label className="space-y-1"><span className={label}>Repeats</span>
        <select className={sel} value={frequency} onChange={(e) => setFrequency(e.target.value as Frequency)}>{(Object.keys(freq) as Frequency[]).map((f) => <option key={f} value={f}>{freq[f]}</option>)}</select></label>
      {frequency !== "once" && <label className="space-y-1"><span className={label}>Last payment (optional)</span><Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} /></label>}
      <label className="space-y-1"><span className={label}>Paid with</span>
        <select className={sel} value={pay} onChange={(e) => setPay(e.target.value)}>
          <option value="pix">Pix</option><option value="cash">Cash</option>
          {cards.map((c) => <option key={c.id} value={c.id}>{c.nickname}</option>)}
        </select></label>
      {isCard && frequency === "once" && <label className="space-y-1"><span className={label}>Split into how many months</span><Input type="number" min={1} value={installments} onChange={(e) => setInstallments(e.target.value)} /></label>}
      <p className="text-xs text-muted-foreground sm:col-span-2">{MONEY_HELP}</p>
      {amount.trim() && value === null && <p role="alert" className="text-sm text-destructive sm:col-span-2">Enter a valid amount. Changes have not been saved.</p>}
      <div className="flex gap-2 sm:col-span-2">
        <Button size="sm" disabled={!valid} onClick={save}>Save changes</Button>
        <Button size="sm" variant="ghost" onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}
