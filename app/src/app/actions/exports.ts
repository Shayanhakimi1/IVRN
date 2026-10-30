"use server";

import { refresh } from "next/cache";
import { createExport } from "@/modules/exports/service";
import { formToObject, runAction, type ActionState } from "@/shared/http/action";

export async function createExportAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { state, result } = await runAction((ctx) => createExport(ctx, formToObject(fd)));
  if (state?.ok && result) {
    refresh();
    return { ok: true, message: `خروجی با ${result.rowCount.toLocaleString("fa-IR")} ردیف ساخته شد؛ از فهرست پایین دریافت کنید.`, extra: { id: result.id } };
  }
  return state;
}
