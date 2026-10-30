"use client";

import { saveSmsTemplatesAction, sendTestSmsAction } from "@/app/actions/sms";
import { ActionForm, FormMessage, SelectField, SubmitButton, TextField } from "@/ui/form";

type Template = { kind: string; title: string; text: string; vars: string[]; recipients: string; bodyId: number | null; enabled: boolean };

const toFa = (s: string) => s.replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);

/** The pattern text with its variables marked, as it must be registered in the panel. */
function PatternText({ text }: { text: string }) {
  const parts = text.split(/(\{\d+\})/);
  return (
    <p className="whitespace-pre-line rounded-xl bg-surface px-3.5 py-3 text-sm leading-7 text-ink ring-1 ring-line-soft">
      {parts.map((p, i) =>
        /^\{\d+\}$/.test(p) ? (
          <span key={i} dir="ltr" className="mx-0.5 rounded-md bg-[#eaf3fa] px-1 font-bold text-[#285d82]">
            {p}
          </span>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </p>
  );
}

export function SmsTemplatesForm({ templates }: { templates: Template[] }) {
  return (
    <ActionForm action={saveSmsTemplatesAction} className="space-y-5">
      <FormMessage />
      {templates.map((t) => (
        <section key={t.kind} className="rounded-2xl border border-line-soft p-4">
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-extrabold text-ink">{t.title}</h3>
            <span className="text-xs text-ink-muted">گیرنده: {t.recipients}</span>
          </div>
          <PatternText text={t.text} />
          <p className="mt-2 text-xs leading-6 text-ink-muted">
            {t.vars.map((v, i) => (
              <span key={v} className="me-3 inline-block">
                <span dir="ltr" className="font-bold text-[#285d82]">{`{${i}}`}</span> {v}
              </span>
            ))}
          </p>
          <div className="mt-3 flex flex-wrap items-end gap-4">
            <TextField
              label="کد الگو (bodyId)"
              name={`${t.kind}.bodyId`}
              inputMode="numeric"
              ltr
              defaultValue={t.bodyId ? String(t.bodyId) : ""}
              placeholder={toFa("123456")}
              className="w-48"
            />
            <label className="mb-2.5 inline-flex items-center gap-2 text-sm text-ink">
              <input type="checkbox" name={`${t.kind}.enabled`} defaultChecked={t.enabled} className="size-4 accent-brand-600" />
              ارسال این پیامک فعال باشد
            </label>
          </div>
        </section>
      ))}
      <SubmitButton>ذخیره‌ی کدهای الگو</SubmitButton>
    </ActionForm>
  );
}

export function TestSmsForm({ kinds }: { kinds: { value: string; label: string }[] }) {
  return (
    <ActionForm action={sendTestSmsAction} className="flex flex-wrap items-end gap-3">
      <SelectField label="الگو" name="kind" options={kinds} defaultValue={kinds[0]?.value} required className="w-52" />
      <TextField label="شماره موبایل" name="mobile" inputMode="tel" ltr required placeholder="09121234567" className="w-52" />
      <SubmitButton variant="secondary">ارسال آزمایشی</SubmitButton>
      <FormMessage />
    </ActionForm>
  );
}
