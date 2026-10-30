"use server";

import { refresh } from "next/cache";
import { createModalityDefinition, setModalityHidden, setModalityStatus, updateModalityDefinition } from "@/modules/modalities/service";
import { formToObject, runAction, type ActionState } from "@/shared/http/action";

/** Parameter rows removed in the form leave gaps; rows without a name are ignored. */
function definitionInput(fd: FormData) {
  const data = formToObject(fd) as { parameters?: (Record<string, string> | undefined)[] };
  data.parameters = (data.parameters ?? []).filter((p): p is Record<string, string> => Boolean(p?.labelFa?.trim()));
  return data;
}

/** Errors for parameters.N refer to the compacted list; map them back to the rendered row index. */
function remap(state: ActionState, fd: FormData) {
  if (!state?.fieldErrors) return state;
  const rows = [...new Set([...fd.keys()].map((k) => /^parameters\.(\d+)\.labelFa$/.exec(k)?.[1]).filter(Boolean) as string[])]
    .filter((i) => String(fd.get(`parameters.${i}.labelFa`) ?? "").trim())
    .sort((a, b) => Number(a) - Number(b));
  state.fieldErrors = Object.fromEntries(Object.entries(state.fieldErrors).map(([k, v]) => [k.replace(/^parameters\.(\d+)/, (_, n) => `parameters.${rows[Number(n)] ?? n}`), v]));
  return state;
}

export async function createModalityAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { state } = await runAction((ctx) => createModalityDefinition(ctx, definitionInput(fd)));
  if (state?.ok) {
    refresh();
    return { ok: true, message: "خدمت اضافه شد. تعرفه‌اش را در «تعرفه خدمات» ثبت کنید." };
  }
  return remap(state, fd);
}

export async function updateModalityDefinitionAction(id: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const { state, result } = await runAction((ctx) => updateModalityDefinition(ctx, id, definitionInput(fd)));
  if (state?.ok) {
    refresh();
    return { ok: true, message: result?.newVersion ? "نسخه‌ی تازه ساخته شد؛ جلسه‌های قبلی با نسخه‌ی قبلی خوانده می‌شوند." : "خدمت ذخیره شد." };
  }
  return remap(state, fd);
}

export async function setModalityStatusAction(id: string, status: "active" | "retired"): Promise<ActionState> {
  const { state } = await runAction((ctx) => setModalityStatus(ctx, id, status));
  if (state?.ok) refresh();
  return state;
}

export async function setModalityHiddenAction(id: string, hidden: boolean): Promise<ActionState> {
  const { state } = await runAction((ctx) => setModalityHidden(ctx, id, hidden));
  if (state?.ok) refresh();
  return state;
}
