"use client";

import { createResetLinkAction } from "@/app/actions/account";
import { formatDateTimeFa } from "@/shared/dates/jalali";
import { CopyLink } from "./copy-link";
import { ActionForm, FormMessage, SubmitButton, useFormCtx } from "./form";

/** The one-time set/reset-password link returned by the last successful submit. */
export function IssuedPasswordLink({ title = "لینک بازنشانی ساخته شد" }: { title?: string }) {
  const { state } = useFormCtx();
  const url = state?.ok ? (state.extra?.url as string | undefined) : undefined;
  if (!url) return null;
  return (
    <CopyLink url={url} title={title}>
      این لینک را فقط به خود کاربر بدهید. یک‌بار مصرف است و تا {formatDateTimeFa(state?.extra?.expiresAt as string)} اعتبار دارد.
    </CopyLink>
  );
}

/** "Create password reset link" control for admins. */
export function ResetLinkButton({ userId, label = "لینک بازنشانی رمز" }: { userId: string; label?: string }) {
  return (
    <ActionForm action={createResetLinkAction}>
      <input type="hidden" name="userId" value={userId} />
      <SubmitButton variant="secondary">{label}</SubmitButton>
      <FormMessage />
      <IssuedPasswordLink />
    </ActionForm>
  );
}
