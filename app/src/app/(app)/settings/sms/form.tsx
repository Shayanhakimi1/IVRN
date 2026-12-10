"use client";

import { saveOrgSmsAction } from "@/app/actions/sms";
import { toFaDigits } from "@/shared/dates/jalali";
import { ActionForm, FormMessage, SubmitButton, TextField } from "@/ui/form";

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

export type SmsClinicianOption = { id: string; fullName: string; mobile: string | null; selected: boolean };

export function OrgSmsForm({
  reminders,
  referrals,
  referralFollowup,
  repeatDays,
  maxCount,
  clinicians,
}: {
  reminders: boolean;
  referrals: boolean;
  referralFollowup: boolean;
  repeatDays: number;
  maxCount: number;
  clinicians: SmsClinicianOption[];
}) {
  return (
    <ActionForm action={saveOrgSmsAction} className="space-y-4">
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
      <div className="space-y-4 rounded-xl border border-line-soft p-3.5">
        <label className="flex items-start gap-3">
          <input type="checkbox" name="smsReferralFollowup" defaultChecked={referralFollowup} className="mt-1 size-4 shrink-0 accent-brand-600" />
          <span>
            <span className="block font-bold text-ink">پیامک پیگیری ارجاع (۱ و ۲ هفته بعد)</span>
            <span className="mt-0.5 block text-xs leading-6 text-ink-muted">
              در سررسید ۷ یا ۱۴ روزه‌ای که برای ارجاع انتخاب شده (بین ساعت ۹ تا ۲۱) ارسال می‌شود و تا پیش از پذیرش یا رد ارجاع تکرار می‌گردد.
            </span>
          </span>
        </label>
        <div className="grid gap-4 border-t border-line-soft pt-3 sm:grid-cols-2">
          <TextField
            label="فاصله‌ی تکرار (روز)"
            name="smsReferralFollowupRepeatDays"
            inputMode="numeric"
            ltr
            defaultValue={String(repeatDays)}
            hint="اگر ارجاع هنوز بررسی نشده باشد، هر چند روز یک‌بار دوباره ارسال شود (۱ تا ۳۰ روز)."
          />
          <TextField
            label="حداکثر تعداد ارسال"
            name="smsReferralFollowupMaxCount"
            inputMode="numeric"
            ltr
            defaultValue={String(maxCount)}
            hint="جمعاً چند بار پیامک پیگیری فرستاده شود (۱ تا ۱۰ بار؛ با ۱ فقط در روز سررسید ارسال می‌شود)."
          />
        </div>
        <div className="border-t border-line-soft pt-3">
          <p className="text-sm font-bold text-ink">درمانگرهای دریافت‌کننده (علاوه بر مدیر مرکز)</p>
          <p className="mt-0.5 text-xs leading-6 text-ink-muted">
            مدیر مرکز و درمانگرِ مشخص‌شده در ارجاع پیامک را دریافت می‌کنند. از این فهرست مشخص کنید کدام درمانگرهای دیگر مرکز نیز این پیامک را بگیرند:
          </p>
          {clinicians.length === 0 ? (
            <p className="mt-2 text-xs text-ink-faint">درمانگر فعالی در این مرکز ثبت نشده است.</p>
          ) : (
            <div className="mt-2.5 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {clinicians.map((c) => (
                <label key={c.id} className="flex cursor-pointer items-center gap-2.5 rounded-xl bg-surface px-3 py-2 text-sm ring-1 ring-line-soft">
                  <input
                    type="checkbox"
                    name="smsReferralFollowupTherapistIds[]"
                    value={c.id}
                    defaultChecked={c.selected}
                    className="size-4 shrink-0 accent-brand-600"
                  />
                  <span className="min-w-0">
                    <span className="block truncate font-semibold text-ink">{c.fullName}</span>
                    <span className="ltr num block text-xs text-ink-faint">{c.mobile ? toFaDigits(c.mobile) : "بدون موبایل"}</span>
                  </span>
                </label>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="flex items-center gap-3 pt-1">
        <SubmitButton>ذخیره</SubmitButton>
        <FormMessage />
      </div>
    </ActionForm>
  );
}
