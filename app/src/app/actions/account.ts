"use server";

import { redirect } from "next/navigation";
import { changePassword, createPasswordResetLink, resetPasswordWithToken } from "@/modules/auth/passwords";
import { formToObject, runAction, type ActionState } from "@/shared/http/action";

export async function changePasswordAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { state } = await runAction((ctx) => changePassword(ctx, formToObject(fd)));
  return state?.ok ? { ok: true, message: "رمز عبور تغییر کرد. نشست‌های دیگر شما بسته شدند." } : state;
}

/** Issues a one-time link; the URL is returned once and never stored in plain text. */
export async function createResetLinkAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { state, result } = await runAction((ctx) => createPasswordResetLink(ctx, String(fd.get("userId") ?? "")));
  if (state?.ok && result) {
    return { ok: true, extra: { url: result.url, expiresAt: result.expiresAt.toISOString() } };
  }
  return state;
}

export async function resetPasswordAction(token: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const { state } = await runAction((_ctx, meta) => resetPasswordWithToken(token, formToObject(fd), meta), { auth: false });
  if (state?.ok) redirect("/login?reset=1");
  return state;
}
