"use client";

import { useState } from "react";
import { DownloadIcon, PrintIcon } from "@/ui/icons";

/** «ذخیره به‌صورت تصویر»: renders the receipt card to a PNG in the browser (fonts and RTL shaping intact). */
export function ReceiptActions({ fileName }: { fileName: string }) {
  const [state, setState] = useState<"idle" | "busy" | "error">("idle");

  async function save() {
    const node = document.getElementById("receipt");
    if (!node) return;
    setState("busy");
    try {
      const { toPng } = await import("html-to-image");
      const url = await toPng(node, { pixelRatio: 2, backgroundColor: "#ffffff", cacheBust: true });
      const a = document.createElement("a");
      a.href = url;
      a.download = `${fileName}.png`;
      a.click();
      setState("idle");
    } catch {
      setState("error");
    }
  }

  return (
    <div className="mt-5 flex flex-wrap items-center justify-center gap-2 print:hidden">
      <button type="button" onClick={save} disabled={state === "busy"} aria-busy={state === "busy" || undefined} className="btn btn-primary gap-1.5">
        {state === "busy" ? <span aria-hidden className="btn-spinner" /> : <DownloadIcon className="size-4" />}
        ذخیره به‌صورت تصویر
      </button>
      <button type="button" onClick={() => window.print()} className="btn btn-secondary gap-1.5">
        <PrintIcon className="size-4" />
        چاپ یا PDF
      </button>
      {state === "error" ? (
        <p role="alert" className="w-full text-center text-sm text-danger">
          ساخت تصویر در این مرورگر ممکن نشد. از «چاپ یا PDF» استفاده کنید یا از صفحه عکس بگیرید.
        </p>
      ) : null}
    </div>
  );
}
