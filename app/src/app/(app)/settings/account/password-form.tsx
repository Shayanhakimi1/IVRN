"use client";

import { changePasswordAction } from "@/app/actions/account";
import { ActionForm, FormMessage, SubmitButton, TextField } from "@/ui/form";

export function ChangePasswordForm() {
  return (
    <ActionForm action={changePasswordAction} className="max-w-xl space-y-4">
      <FormMessage />
      <TextField label="رمز فعلی" name="currentPassword" type="password" required ltr autoComplete="current-password" />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="رمز جدید" name="newPassword" type="password" required ltr autoComplete="new-password" hint="حداقل ۱۰ کاراکتر" />
        <TextField label="تکرار رمز جدید" name="passwordRepeat" type="password" required ltr autoComplete="new-password" />
      </div>
      <SubmitButton>تغییر رمز</SubmitButton>
    </ActionForm>
  );
}
