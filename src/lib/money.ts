/** Brazilian reais: dot groups thousands; comma introduces up to two decimals. */
export function parseReais(value: string): number | null {
  const raw = value.trim();
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(raw)) return null;
  const amount = Number(raw.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(amount) && Number.isSafeInteger(Math.round(amount * 100)) ? amount : null;
}
export function formatReaisInput(amount: number): string {
  return amount.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
/** Only for previously persisted text, never for interpreting newly typed amounts. */
export function migrateStoredMoney(value: string): string {
  return /^\d+\.\d{1,2}$/.test(value) ? formatReaisInput(Number(value)) : value;
}
export const MONEY_HELP = "Use dots for thousands and a comma for decimals, e.g. 1.000,50.";
