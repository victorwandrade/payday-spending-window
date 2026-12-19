<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Architecture

- Card savings use per-card draft inputs with explicit Save submission; persist before updating displayed totals so confirmation reflects stored money.

- Recurring expense schedules live in `finance.ts`; card billing cycles and installment projections live in `cards.ts`. Card costs are grouped by payment-due month, not purchase month.
- The home page is split into tabs (income/left over, cards, recurring costs, savings) held in local state; all share one entries list so leftover math sees everything.
- The Windows program (electron/main.cjs) serves the DESKTOP=1 prerendered home page on fixed 127.0.0.1:47321 so hydration matches the initial page and localStorage keeps the same origin across launches; never change the port.

- Paid statements are keyed by card and due date; billing state stores payment history and remaining reserves together, so paying a bill consumes reserves once without deleting scheduled costs.
