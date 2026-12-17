import { useId, useState } from "react";
import { Input } from "@/components/ui/input";
import { statementFunding } from "@/lib/cards";
import { brl } from "@/lib/finance";

export function StatementSavingsPlanner({ total, saved, today, due }: { total: number; saved: number; today: string; due: string }) {
  const id = useId();
  const [start, setStart] = useState(today);
  const [deadline, setDeadline] = useState(due);
  const [frequency, setFrequency] = useState("weekly");
  const funding = statementFunding(total, saved, start, deadline);
  const option = funding.options.find((item) => item.frequency === frequency);
  return (
    <div className="mt-4 rounded-xl border bg-muted/30 p-4">
      <h3 className="text-sm font-medium">Helping you save for this next statement</h3>
      {funding.excess > 0 && <p className="mt-2 text-sm text-income">Above this statement: <span className="font-mono">{brl(funding.excess)}</span> available for future statements.</p>}
      <p className="mt-2 text-xs text-muted-foreground">Based on the money saved for this card. Contributions include your start date and any scheduled payment on the target date.</p>
      <div className="mt-3 grid gap-3">
        <div>
          <label htmlFor={`${id}-frequency`} className="block text-xs text-muted-foreground">Save every</label>
          <select id={`${id}-frequency`} className="mt-1 w-full rounded-lg border bg-background p-2 text-sm" value={frequency} onChange={(event) => setFrequency(event.target.value)}>
            <option value="weekly">Weekly</option>
            <option value="biweekly">Biweekly (every 14 days)</option>
          </select>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label htmlFor={`${id}-start`} className="block text-xs text-muted-foreground">Starting on</label><Input id={`${id}-start`} className="mt-1" type="date" value={start} onChange={(event) => setStart(event.target.value)} /></div>
          <div><label htmlFor={`${id}-deadline`} className="block text-xs text-muted-foreground">Date you want the money by</label><Input id={`${id}-deadline`} className="mt-1" type="date" value={deadline} onChange={(event) => setDeadline(event.target.value)} /></div>
        </div>
      </div>
      {deadline > due && <p className="mt-2 text-xs text-expense">This target is after the statement due date. Choose an earlier date to be ready on time.</p>}
      {!start || !deadline ? <p className="mt-3 text-sm">Choose both dates to calculate your plan.</p> : start > deadline ? <p className="mt-3 text-sm text-expense">The target date must be on or after the start date.</p> : funding.remaining === 0 ? <p className="mt-3 text-sm text-income">This statement is fully covered. No additional savings needed.</p> : option && <div className="mt-3 text-sm" aria-live="polite">
        <p>Save <span className="font-mono font-medium">{brl(option.amount)}</span> {frequency === "weekly" ? "each week" : "every 14 days"}.</p>
        <p className="mt-1 text-xs text-muted-foreground">{option.payments} contributions to cover {brl(funding.remaining)}. Rounded up to the nearest cent.</p>
      </div>}
      <p className="mt-2 text-xs text-muted-foreground">Planning only: this does not add expenses or mark money as saved. Use Save above when you set money aside.</p>
    </div>
  );
}