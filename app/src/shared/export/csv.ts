import { cellText, type Table } from "./table";

const quote = (s: string) => (/[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/** RFC 4180 CSV with a UTF-8 BOM, so Excel opens Persian text correctly. */
export function toCsv(table: Table): Uint8Array {
  const lines = [table.columns.map((c) => quote(c.header)), ...table.rows.map((r) => r.map((v) => quote(cellText(v))))].map((l) => l.join(","));
  return new TextEncoder().encode(`﻿${lines.join("\r\n")}\r\n`);
}

/** The data dictionary of tables as a CSV: table, column, header, description. */
export function dictionaryCsv(tables: Table[]): Uint8Array {
  return toCsv({
    name: "dictionary",
    columns: [
      { key: "table", header: "جدول", description: "" },
      { key: "column", header: "ستون", description: "" },
      { key: "header", header: "عنوان", description: "" },
      { key: "description", header: "توضیح", description: "" },
    ],
    rows: tables.flatMap((t) => t.columns.map((c) => [t.name, c.key, c.header, c.description])),
  });
}
