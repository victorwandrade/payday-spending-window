import { useId, useState } from "react";
import { Input } from "@/components/ui/input";
import { statementFunding } from "@/lib/cards";
import { brl } from "@/lib/finance";
import { Button } from "@/components/ui/button";
import { type CardFundingPlan } from "@/lib/weekly-plan";

export function StatementSavingsPlanner({ total, saved, today, due, plan, onSave }: { total: number; saved: number; today: string; due: string; plan: CardFundingPlan | undefined; onSave: (plan: CardFundingPlan | null) => void }) {
  const id = useId();
  const current = plan?.due === due ? plan : undefined;
  const [start, setStart] = useState(current?.start ?? today);
  const [deadline, setDeadline] = useState(current?.deadline ?? due);
  const [frequency, setFrequency] = useState<"weekly" | "biweekly">(current?.frequency ?? "weekly");
  const [message, setMessage] = useState("");
  const savePlan = () => {
    if (!start || !deadline || start > deadline || deadline > due) { setMessage("Choose a start and target date on or before the statement due date."); return; }
    try { onSave({ due, start, deadline, frequency }); setMessage("Schedule saved for your weekly salary plan. No money has been marked saved."); }
    catch { setMessage("Could not save the schedule. Please try again."); }
  };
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
          <select id={`${id}-frequency`} className="mt-1 w-full rounded-lg border bg-background p-2 text-sm" value={frequency} onChange={(event) => { setFrequency(event.target.value === "biweekly" ? "biweekly" : "weekly"); setMessage(""); }}>
            <option value="weekly">Weekly</option>
            <option value="biweekly">Biweekly (every 14 days)</option>
          </select>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label htmlFor={`${id}-start`} className="block text-xs text-muted-foreground">Starting on</label><Input id={`${id}-start`} className="mt-1" type="date" value={start} onChange={(event) => { setStart(event.target.value); setMessage(""); }} /></div>
          <div><label htmlFor={`${id}-deadline`} className="block text-xs text-muted-foreground">Date you want the money by</label><Input id={`${id}-deadline`} className="mt-1" type="date" value={deadline} onChange={(event) => { setDeadline(event.target.value); setMessage(""); }} /></div>
        </div>
      </div>
      {deadline > due && <p className="mt-2 text-xs text-expense">This target is after the statement due date. Choose an earlier date to be ready on time.</p>}
      {!start || !deadline ? <p className="mt-3 text-sm">Choose both dates to calculate your plan.</p> : start > deadline ? <p className="mt-3 text-sm text-expense">The target date must be on or after the start date.</p> : funding.remaining === 0 ? <p className="mt-3 text-sm text-income">This statement is fully covered. No additional savings needed.</p> : option && <div className="mt-3 text-sm" aria-live="polite">
        <p>Save <span className="font-mono font-medium">{brl(option.amount)}</span> {frequency === "weekly" ? "each week" : "every 14 days"}.</p>
        <p className="mt-1 text-xs text-muted-foreground">{option.payments} contributions to cover {brl(funding.remaining)}. Rounded up to the nearest cent.</p>
      </div>}
      <div className="mt-4 flex flex-wrap gap-2"><Button size="sm" onClick={savePlan}>Save contribution schedule</Button>{plan && <Button size="sm" variant="outline" onClick={() => { try { onSave(null); setMessage("Schedule removed from weekly planning."); } catch { setMessage("Could not remove this schedule. Please try again."); } }}>Remove schedule</Button>}</div>
      <p role="status" className="mt-2 text-xs">{message}</p>
      {current && <p className="mt-2 text-xs text-muted-foreground">Saved schedule: {current.frequency === "weekly" ? "Weekly" : "Biweekly"}, {current.start} through {current.deadline}. Contributions recalculate from the current balance.</p>}
      {plan && !current && <p className="mt-2 text-xs text-muted-foreground">Your saved schedule belongs to an earlier statement. Save a new schedule for this statement to include it in weekly planning.</p>}
      <p className="mt-2 text-xs text-muted-foreground">Planning only: this does not add expenses or mark money as saved. Use Save above when you set money aside.</p>
    </div>
  );
}