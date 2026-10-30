"use client";

import { PrintIcon } from "./icons";

/** Opens the browser's print dialog («چاپ یا ذخیره به‌صورت PDF»); hidden on the printed page. */
export function PrintButton({ children = "چاپ یا PDF" }: { children?: string }) {
  return (
    <button type="button" onClick={() => window.print()} className="btn btn-primary gap-1.5 print:hidden">
      <PrintIcon className="size-4" />
      {children}
    </button>
  );
}
