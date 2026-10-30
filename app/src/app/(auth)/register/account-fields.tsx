"use client";

import { TextField } from "@/ui/form";
import { FormSection } from "@/ui/form-section";

/** Shared sign-in fields of both registration forms. */
export function AccountFields({ title }: { title: string }) {
  return (
    <FormSection title={title} description="با این نام کاربری و رمز وارد سامانه می‌شوید.">
      <TextField label="نام و نام خانوادگی" name="account.fullName" required autoComplete="name" />
      <TextField label="موبایل" name="account.mobile" required inputMode="tel" ltr placeholder="09xxxxxxxxx" autoComplete="tel" />
      <TextField label="نام کاربری" name="account.username" required ltr autoComplete="username" hint="حروف انگلیسی، عدد و . _ -" />
      <TextField label="ایمیل" name="account.email" type="email" ltr autoComplete="email" />
      <TextField label="رمز عبور" name="account.password" type="password" required ltr autoComplete="new-password" hint="حداقل ۱۰ کاراکتر" />
      <TextField label="تکرار رمز عبور" name="passwordRepeat" type="password" required ltr autoComplete="new-password" />
    </FormSection>
  );
}
