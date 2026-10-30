"use client";

import { updateOrganizationAction } from "@/app/actions/settings";
import { ActionForm, CheckboxGroup, FormMessage, JalaliDateField, SelectField, SubmitButton, TextAreaField, TextField } from "@/ui/form";
import { Full, FormSection } from "@/ui/form-section";
import { options } from "@/ui/labels";

type Values = {
  name: string;
  founderName: string | null;
  province: string | null;
  city: string | null;
  phone: string | null;
  foundedOn: string | null;
  licenseStatus: string | null;
  website: string | null;
  socialUrl: string | null;
  activityAreas: string[];
  address: string | null;
  publicMessage: string | null;
  acceptsReferrals: boolean;
};

export function OrganizationSettingsForm({ values: v }: { values: Values }) {
  return (
    <ActionForm action={updateOrganizationAction} className="space-y-6">
      <FormMessage />
      <FormSection title="اطلاعات مرکز">
        <TextField label="نام مرکز" name="organization.name" required defaultValue={v.name} />
        <TextField label="مؤسس مرکز" name="organization.founderName" defaultValue={v.founderName ?? ""} />
        <TextField label="استان" name="organization.province" required defaultValue={v.province ?? ""} />
        <TextField label="شهر" name="organization.city" required defaultValue={v.city ?? ""} />
        <TextField label="تلفن" name="organization.phone" required ltr inputMode="tel" defaultValue={v.phone ?? ""} />
        <JalaliDateField label="تاریخ تأسیس" name="organization.foundedOn" defaultIso={v.foundedOn} />
        <SelectField label="وضعیت پروانه" name="organization.licenseStatus" required options={options("licenseStatus")} defaultValue={v.licenseStatus} />
        <TextField label="وب‌سایت" name="organization.website" ltr defaultValue={v.website ?? ""} />
        <TextField label="صفحات مجازی" name="organization.socialUrl" ltr defaultValue={v.socialUrl ?? ""} className={Full} />
        <CheckboxGroup
          label="زمینه فعالیت"
          name="organization.activityAreas"
          required
          options={options("activityArea")}
          defaultValues={v.activityAreas}
          className={Full}
        />
        <TextAreaField label="آدرس" name="organization.address" required rows={2} defaultValue={v.address} className={Full} />
        <TextAreaField label="پیام مرکز" name="organization.publicMessage" rows={2} defaultValue={v.publicMessage} className={Full} />
      </FormSection>
      <FormSection title="ارجاع بیمار" description="مراکزی که فیزیوتراپی انجام می‌دهند در فهرست مقصد ارجاع سایر کلینیک‌ها و بیمارستان‌ها دیده می‌شوند.">
        <SelectField
          label="این مرکز فیزیوتراپی انجام می‌دهد و ارجاع می‌پذیرد؟"
          name="organization.acceptsReferrals"
          required
          options={options("acceptsReferrals")}
          defaultValue={String(v.acceptsReferrals)}
          className={Full}
        />
      </FormSection>
      <SubmitButton>ذخیره تغییرات</SubmitButton>
    </ActionForm>
  );
}
