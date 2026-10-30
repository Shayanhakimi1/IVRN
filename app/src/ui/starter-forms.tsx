"use client";

import { importStarterAction, updateFromStarterAction } from "@/app/actions/assessments";
import { toFaDigits } from "@/shared/dates/jalali";
import { ActionForm, FormMessage, SubmitButton } from "./form";
import { Badge } from "./components";
import { label } from "./labels";

type Starter = { key: string; nameFa: string; trackCode: string; descriptionFa: string; fieldCount: number; measureCount: number; imported: boolean };

/**
 * The ready assessment forms (requirements §6), one click away from a draft the clinical lead
 * reviews. A form already imported can take the latest content as a new draft version.
 */
export function StarterForms({ starters }: { starters: Starter[] }) {
  return (
    <ul className="space-y-3">
      {starters.map((s) => (
        <li key={s.key} className="rounded-2xl bg-surface p-4 ring-1 ring-line-soft">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-bold text-ink">{s.nameFa}</p>
            <Badge tone="blue">{label("templateTrack", s.trackCode)}</Badge>
            <span className="num text-xs text-ink-muted">
              {toFaDigits(s.fieldCount)} فیلد · {toFaDigits(s.measureCount)} معیار
            </span>
          </div>
          <p className="mt-1 text-xs leading-6 text-ink-muted">{s.descriptionFa}</p>
          {s.imported ? (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <p className="text-xs font-semibold text-success">در فهرست فرم‌های مرکز است.</p>
              <ActionForm action={updateFromStarterAction.bind(null, s.key)} className="flex flex-wrap items-center gap-3">
                <SubmitButton variant="secondary">به‌روزرسانی با آخرین نسخه‌ی فرم آماده (پیش‌نویس تازه)</SubmitButton>
                <FormMessage />
              </ActionForm>
            </div>
          ) : (
            <ActionForm action={importStarterAction.bind(null, s.key)} className="mt-3 flex flex-wrap items-center gap-3">
              <SubmitButton variant="secondary">وارد کردن به‌صورت پیش‌نویس</SubmitButton>
              <FormMessage />
            </ActionForm>
          )}
        </li>
      ))}
    </ul>
  );
}
