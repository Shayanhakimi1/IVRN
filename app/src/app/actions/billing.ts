"use server";

import { refresh } from "next/cache";
import { issueInvoice, updateBillingSettings, voidInvoice } from "@/modules/billing/service";
import { formToObject, runAction, type ActionState } from "@/shared/http/action";

export async function updatePricesAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  // Empty price fields are kept: clearing one removes that service's price.
  const data = formToObject(fd, { keepEmpty: true }) as { prices?: Record<string, string> };
  const { state } = await runAction((ctx) =>
    updateBillingSettings(ctx, { prices: data.prices ?? {}, therapistCanEditFees: fd.get("therapistCanEditFees") === "on" }),
  );
  if (state?.ok) {
    refresh();
    return { ok: true, message: "تعرفه‌ها ذخیره شد." };
  }
  return state;
}

/** Issues the session day's invoice; returns the owner's link in `extra.url` to copy or share. */
export async function issueInvoiceAction(sessionId: string): Promise<ActionState> {
  const { state, result } = await runAction((ctx) => issueInvoice(ctx, sessionId));
  if (state?.ok && result) {
    refresh();
    return { ok: true, message: "فاکتور صادر شد.", extra: { url: result.url, number: result.number, total: result.total } };
  }
  return state;
}

export async function voidInvoiceAction(invoiceId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const { state } = await runAction((ctx) => voidInvoice(ctx, invoiceId, formToObject(fd)));
  if (state?.ok) {
    refresh();
    return { ok: true, message: "فاکتور باطل شد؛ خدمات آن دوباره قابل فاکتور هستند." };
  }
  return state;
}
