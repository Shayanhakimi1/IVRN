"use client";

import type { ActionState } from "@/shared/http/action";
import { ActionForm, FormMessage, SubmitButton, TextAreaField } from "./form";
import { AlertIcon } from "./icons";

/**
 * «حذف پرونده» / «حذف دوره درمان»: folded away, with a reason and an explicit confirmation, so a
 * stray click never deletes. The record disappears from every list; the server keeps it hidden,
 * not erased, and the audit trail records who deleted it and why.
 */
export function DeleteRecordForm(props: {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  title: string;
  /** What disappears with it, e.g. «همه‌ی دوره‌ها و جلسه‌های این بیمار». */
  consequence: string;
  confirmLabel: string;
}) {
  return (
    <details className="group rounded-[15px] border border-danger/25 bg-danger-50/40 px-5 py-3">
      <summary className="flex cursor-pointer list-none items-center gap-2 py-1 text-sm font-bold text-danger">
        <AlertIcon className="size-4" />
        {props.title}
      </summary>
      <ActionForm action={props.action} className="mt-3 space-y-4">
        <FormMessage />
        <p className="text-sm leading-7 text-ink-soft">
          {props.consequence} از همه‌ی فهرست‌ها، گزارش‌ها و جست‌وجوها حذف می‌شود و نوبت‌های آینده لغو می‌شوند. این کار از داخل سامانه برگشت ندارد.
        </p>
        <TextAreaField label="دلیل حذف" name="reason" required rows={2} placeholder="مثلاً پرونده‌ی تکراری یا ثبت اشتباه" />
        <label className="choice-chip bg-white">
          <input type="checkbox" name="confirm" value="yes" required className="sr-only" />
          <span aria-hidden className="choice-chip-box" />
          مطمئنم؛ حذف شود
        </label>
        <div>
          <SubmitButton variant="danger">{props.confirmLabel}</SubmitButton>
        </div>
      </ActionForm>
    </details>
  );
}
