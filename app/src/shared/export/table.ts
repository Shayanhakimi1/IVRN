/** A table to export: column headers (Persian), optional column keys for the dictionary, rows. */
export type Cell = string | number | boolean | null | undefined;
export type Column = { key: string; header: string; description: string; width?: number };
export type Table = { name: string; columns: Column[]; rows: Cell[][] };

/**
 * Cells that a spreadsheet would read as a formula (=, +, -, @, tab, CR) are prefixed with an
 * apostrophe, so an exported value can never run as a formula (CSV injection). Numbers stay numbers.
 */
export function safeText(v: string): string {
  return /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
}

export function cellText(v: Cell): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "boolean") return v ? "بله" : "خیر";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "";
  return safeText(v);
}
