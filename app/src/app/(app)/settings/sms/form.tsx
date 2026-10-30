"use client";

import { saveOrgSmsAction } from "@/app/actions/sms";
import { ActionForm, FormMessage, SubmitButton } from "@/ui/form";

function Switch({ name, checked, title, hint }: { name: string; checked: boolean; title: string; hint: string }) {
  return (
    <label className="flex items-start gap-3 rounded-xl border border-line-soft p-3.5">
      <input type="checkbox" name={name} defaultChecked={checked} className="mt-1 size-4 shrink-0 accent-brand-600" />
      <span>
        <span className="block font-bold text-ink">{title}</span>
        <span className="mt-0.5 block text-xs leading-6 text-ink-muted">{hint}</span>
      </span>
    </label>
  );
}

export function OrgSmsForm({ reminders, referrals }: { reminders: boolean; referrals: boolean }) {
  return (
    <ActionForm action={saveOrgSmsAction} className="space-y-3">
      <Switch
        name="smsReminders"
        checked={reminders}
        title="یادآوری نوبت به صاحب حیوان"
        hint="روز قبل از هر نوبت (بین ساعت ۹ تا ۲۱) به موبایل صاحب اصلی حیوان: نام حیوان، روز، ساعت، نام و تلفن مرکز."
      />
      <Switch
        name="smsReferrals"
        checked={referrals}
        title="پیامک ارجاع‌ها"
        hint="ارجاع تازه به مدیر مرکز و درمانگر؛ پذیرش یا رد ارجاع‌هایی که این مرکز فرستاده به ارجاع‌دهنده و مدیر مرکز."
      />
      <div className="flex items-center gap-3 pt-1">
        <SubmitButton>ذخیره</SubmitButton>
        <FormMessage />
      </div>
    </ActionForm>
  );
}
