import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { brl, fromISO, toISO, type Entry } from "@/lib/finance";
import { payStatement, type CreditCard, type PaidStatement } from "@/lib/cards";

const label = (date: string) => fromISO(date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

export function StatementPaymentControls({ card, due, entries, saved, paid, onPaid, onUndo }: {
  card: CreditCard; due: string; entries: Entry[]; saved: number;
  paid: Record<string, PaidStatement>;
  onPaid: (card: CreditCard, due: string) => void;
  onUndo: (card: CreditCard, due: string) => void;
}) {
  const id = useId();
  const [show, setShow] = useState(false);
  const [chosen, setChosen] = useState("");
  const anchor = fromISO(due);
  const dates = Array.from({ length: 4 }, (_, i) => {
    const month = new Date(anchor.getFullYear(), anchor.getMonth() - i, 1);
    return toISO(new Date(month.getFullYear(), month.getMonth(), Math.min(card.dueDay, new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate())));
  });
  const selected = dates.includes(chosen) ? chosen : due;
  const mark = (date: string) => {
    const { payment } = payStatement(entries, card, date, saved);
    if (window.confirm(`Mark ${card.nickname}'s statement due ${label(date)} (${brl(payment.total)}) as fully paid? ${brl(payment.savedUsed)} will be used from your saved money. Expenses stay in your history.`)) onPaid(card, date);
  };
  return (
    <div className="mt-4 border-t pt-3">
      <Button size="sm" variant="outline" onClick={() => mark(due)}>Mark {card.nickname} statement as paid</Button>
      <p className="mt-1 text-xs text-muted-foreground">Due {label(due)} · Fully paid bills move out of your next-statement goal.</p>
      <button type="button" className="mt-2 text-xs text-primary underline" onClick={() => setShow(!show)}>{show ? "Hide payment history" : "Recent statements & payment history"}</button>
      {show && <div className="mt-3 space-y-2">
        <label htmlFor={id} className="block text-xs">Statement to mark paid</label>
        <select id={id} className="w-full rounded-md border bg-background p-2 text-sm" value={selected} onChange={(e) => setChosen(e.target.value)}>
          {dates.map((date) => <option key={date} value={date}>{label(date)}{paid[date] ? " · Paid" : ""}</option>)}
        </select>
        <Button size="sm" disabled={!!paid[selected]} onClick={() => mark(selected)}>Mark selected statement paid</Button>
        <p className="text-xs text-muted-foreground">Choose a previous bill if you paid it yesterday.</p>
        {Object.entries(paid).sort(([a], [b]) => b.localeCompare(a)).map(([date, payment]) => <div key={date} className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span>Paid · {label(date)} · {brl(payment.total)}</span>
          <Button size="sm" variant="ghost" onClick={() => { if (window.confirm("Undo this payment and restore the saved money used?")) onUndo(card, date); }}>Undo payment</Button>
        </div>)}
      </div>}
    </div>
  );
}
