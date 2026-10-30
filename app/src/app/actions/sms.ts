"use server";

import { refresh } from "next/cache";
import { saveOrgSms, saveSmsTemplates, sendTestSms } from "@/modules/sms/service";
import { formToObject, runAction, type ActionState } from "@/shared/http/action";

export async function saveSmsTemplatesAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { state } = await runAction((ctx) => saveSmsTemplates(ctx, formToObject(fd, { keepEmpty: true })));
  if (state?.ok) {
    refresh();
    return { ok: true, message: "کدهای الگو ذخیره شد." };
  }
  return state;
}

export async function sendTestSmsAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { state, result } = await runAction((ctx) => sendTestSms(ctx, formToObject(fd)));
  if (!state?.ok || !result) return state;
  refresh();
  if (result.status === "sent") return { ok: true, message: "پیامک آزمایشی ارسال شد." };
  return { ok: false, message: result.error ?? "پیامک ارسال نشد." };
}

export async function saveOrgSmsAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { state } = await runAction((ctx) => saveOrgSms(ctx, formToObject(fd)));
  if (state?.ok) {
    refresh();
    return { ok: true, message: "تنظیمات پیامک ذخیره شد." };
  }
  return state;
}
