"use client";

import { registerOrganizationAction } from "@/app/actions/registration";
import { ActionForm, CheckboxGroup, FormMessage, JalaliDateField, SelectField, SubmitButton, TextAreaField, TextField } from "@/ui/form";
import { Full, FormSection } from "@/ui/form-section";
import { options } from "@/ui/labels";
import { AccountFields } from "../account-fields";

/** `referrer`: a clinic or hospital that only refers patients for physiotherapy (D-23). */
export function OrganizationRegisterForm({ referrer = false }: { referrer?: boolean }) {
  return (
    <ActionForm action={registerOrganizationAction} className="space-y-6">
      <FormMessage />
      <FormSection title="مشخصات مرکز">
        <TextField label="نام مرکز" name="organization.name" required />
        <TextField label="مؤسس مرکز" name="organization.founderName" />
        <TextField label="استان" name="organization.province" required />
        <TextField label="شهر" name="organization.city" required />
        <TextField label="تلفن" name="organization.phone" required ltr inputMode="tel" />
        <JalaliDateField label="تاریخ تأسیس" name="organization.foundedOn" />
        <SelectField label="وضعیت پروانه" name="organization.licenseStatus" required options={options("licenseStatus")} />
        <TextField label="وب‌سایت" name="organization.website" ltr />
        <TextField label="صفحات مجازی" name="organization.socialUrl" ltr className={Full} />
        <CheckboxGroup label="زمینه فعالیت" name="organization.activityAreas" required options={options("activityArea")} className={Full} />
        <TextAreaField label="آدرس" name="organization.address" required rows={2} className={Full} />
        <TextAreaField label="پیام مرکز" name="organization.publicMessage" rows={2} className={Full} hint="اختیاری؛ برای معرفی کوتاه مرکز." />
        <SelectField
          label="این مرکز فیزیوتراپی انجام می‌دهد و ارجاع می‌پذیرد؟"
          name="organization.acceptsReferrals"
          required
          options={options("acceptsReferrals")}
          defaultValue={referrer ? "false" : "true"}
          className={Full}
        />
      </FormSection>
      <AccountFields title="حساب مدیر مرکز" />
      <SubmitButton>{referrer ? "ارسال درخواست ثبت" : "ثبت مرکز"}</SubmitButton>
    </ActionForm>
  );
}
