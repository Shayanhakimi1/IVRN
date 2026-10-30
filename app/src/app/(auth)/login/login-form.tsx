"use client";

import { loginAction } from "@/app/actions/auth";
import { ActionForm, FormMessage, SubmitButton, TextField } from "@/ui/form";

export function LoginForm() {
  return (
    <ActionForm action={loginAction} className="space-y-5">
      <FormMessage />
      <TextField label="نام کاربری" name="username" required autoComplete="username" ltr />
      <TextField label="رمز عبور" name="password" type="password" required autoComplete="current-password" ltr />
      <div className="pt-1 [&>button]:w-full">
        <SubmitButton>ورود</SubmitButton>
      </div>
    </ActionForm>
  );
}
