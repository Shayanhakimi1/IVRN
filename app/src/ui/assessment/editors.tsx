"use client";

import { amendAssessmentAction, saveAssessmentAction } from "@/app/actions/assessments";
import type { TemplateSnapshot } from "@/shared/db/schema/assessments";
import { ActionForm, FieldError, FormMessage, LeaveGuard, SubmitButton, TextAreaField } from "@/ui/form";
import { AssessmentFields, type InitialAnswers } from "./assessment-fields";

/** Explicit confirmation for irreversible steps (finalize, publish); errors land on "confirm". */
export function ConfirmCheck({ children }: { children: React.ReactNode }) {
  return (
    <div data-field="confirm">
      <label className="choice-chip h-auto py-2 leading-6">
        <input type="checkbox" name="confirm" className="sr-only" />
        <span aria-hidden className="choice-chip-box shrink-0" />
        <span>{children}</span>
      </label>
      <FieldError name="confirm" />
    </div>
  );
}

/** Draft editor: save incomplete at any time; finalize validates and locks this exact version. */
export function AssessmentEditor({
  id,
  snapshot,
  initial,
  canFinalize,
}: {
  id: string;
  snapshot: TemplateSnapshot;
  initial: InitialAnswers;
  canFinalize: boolean;
}) {
  return (
    <ActionForm action={saveAssessmentAction.bind(null, id)} className="space-y-6">
      <LeaveGuard />
      <FormMessage />
      <AssessmentFields snapshot={snapshot} initial={initial} />
      <div className="sticky bottom-0 z-10 -mx-4 border-t border-line-soft bg-white/95 px-4 py-4 backdrop-blur sm:-mx-7 sm:px-7">
        <div className="flex flex-wrap items-center gap-3">
          <span className="sr-only">مرحله‌ی ۴: بازبینی و ثبت</span>
          <SubmitButton variant="secondary" name="intent" value="save">
            ذخیره پیش‌نویس
          </SubmitButton>
          {canFinalize ? (
            <>
              <span aria-hidden className="mx-1 h-8 w-px bg-line-soft" />
              <ConfirmCheck>اطلاعات را بررسی کردم؛ پس از نهایی‌سازی فقط با اصلاحیه‌ی دلیل‌دار تغییر می‌کند.</ConfirmCheck>
              <SubmitButton name="intent" value="finalize">
                نهایی‌سازی ارزیابی
              </SubmitButton>
            </>
          ) : (
            <p className="text-xs text-ink-muted">نهایی‌سازی با دامپزشک یا تراپیست مسئول است.</p>
          )}
        </div>
      </div>
    </ActionForm>
  );
}

/** Amendment: a mandatory reason; only changed values are recorded, the originals stay. */
export function AmendmentEditor({ id, snapshot, initial }: { id: string; snapshot: TemplateSnapshot; initial: InitialAnswers }) {
  return (
    <ActionForm action={amendAssessmentAction.bind(null, id)} className="space-y-6">
      <LeaveGuard />
      <FormMessage />
      <section className="rounded-[15px] border border-amber-100 bg-amber-50 p-5">
        <TextAreaField
          label="دلیل اصلاح"
          name="reason"
          required
          rows={2}
          hint="دلیل، نام شما و زمان در سابقه‌ی ارزیابی و ممیزی می‌ماند. مقدار قبلی حذف نمی‌شود."
        />
      </section>
      <AssessmentFields snapshot={snapshot} initial={initial} />
      <div className="sticky bottom-0 z-10 -mx-4 border-t border-line-soft bg-white/95 px-4 py-4 backdrop-blur sm:-mx-7 sm:px-7">
        <SubmitButton>ثبت اصلاحیه</SubmitButton>
      </div>
    </ActionForm>
  );
}
