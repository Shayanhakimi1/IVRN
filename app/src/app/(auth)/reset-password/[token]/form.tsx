"use client";

import { resetPasswordAction } from "@/app/actions/account";
import { ActionForm, FormMessage, SubmitButton, TextField } from "@/ui/form";

export function ResetPasswordForm({ token }: { token: string }) {
  return (
    <ActionForm action={resetPasswordAction.bind(null, token)} className="space-y-5">
      <FormMessage />
      <TextField label="رمز جدید" name="newPassword" type="password" required ltr autoComplete="new-password" hint="حداقل ۱۰ کاراکتر" />
      <TextField label="تکرار رمز جدید" name="passwordRepeat" type="password" required ltr autoComplete="new-password" />
      <div className="[&>button]:w-full">
        <SubmitButton>ذخیره رمز و ورود</SubmitButton>
      </div>
    </ActionForm>
  );
}
