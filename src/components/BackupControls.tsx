import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { createBackup, parseBackup, restoreBackup, type LocalBackup } from "@/lib/backups";

export function BackupControls() {
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<LocalBackup | null>(null);
  const [message, setMessage] = useState("");
  const backup = () => {
    try {
      const data = createBackup(localStorage);
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      const a = document.createElement("a"); a.href = url;
      a.download = `Saldo-backup-${data.createdAt.slice(0, 19).replace(/:/g, "-")}.json`;
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage("Backup download started. Keep the JSON file on your computer; it contains your financial information.");
    } catch { setMessage("Could not create a backup. Your current data has not changed."); }
  };
  const read = async (file: File | undefined) => {
    setPending(null); setMessage("");
    if (!file) return;
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error("Too large");
      setPending(parseBackup(await file.text()));
    } catch { setMessage("This is not a valid complete Saldo backup (maximum 10 MB). Nothing was changed."); }
    finally { if (input.current) input.current.value = ""; }
  };
  const restore = () => {
    if (!pending) return;
    try { restoreBackup(localStorage, pending); window.location.reload(); }
    catch { setMessage("Could not restore the backup. Your previous data was retained. Please try again."); }
  };
  return <section aria-label="Local backups" className="mt-4 rounded-xl border bg-card p-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-sm font-medium">Keep a local copy</h2><p className="mt-1 text-xs text-muted-foreground">Back up costs, cards, savings, paid statements, salary and weekly plans. Files stay on your computer.</p></div>
      <div className="flex gap-2"><Button variant="outline" onClick={backup}>Backup</Button><Button variant="outline" onClick={() => input.current?.click()}>Import backup</Button></div>
    </div>
    <input ref={input} type="file" accept=".json,application/json" aria-label="Backup file" className="sr-only" onChange={e => { void read(e.target.files?.[0]); }} />
    {pending && <div className="mt-3 rounded-lg border p-3 text-sm">
      <p>Backup from {new Date(pending.createdAt).toLocaleString("en-US")} · Saldo {pending.appVersion}</p>
      <p className="mt-1">This replaces all current Saldo data, including payment history and savings. Download a backup of your current data first if you want to keep it. Unsaved input is not included.</p>
      <div className="mt-3 flex flex-wrap gap-2"><Button onClick={restore}>Replace data with backup</Button><Button variant="ghost" onClick={() => setPending(null)}>Cancel import</Button></div>
    </div>}
    {message && <p role="status" className="mt-3 text-sm">{message}</p>}
  </section>;
}
