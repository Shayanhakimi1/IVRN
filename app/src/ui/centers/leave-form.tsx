"use client";

import { leaveOrganizationAction } from "@/app/actions/auth";
import { ConfirmCheck } from "@/ui/assessment/editors";
import { ActionForm, FormMessage, SubmitButton, TextAreaField } from "@/ui/form";

/** «خروج از مرکز» (or withdrawing a pending request), behind a disclosure with an explicit tick. */
export function LeaveCenterForm({ organizationId, pending }: { organizationId: string; pending: boolean }) {
  return (
    <details className="group">
      <summary className="cursor-pointer list-none text-sm font-semibold text-danger hover:underline">{pending ? "لغو درخواست" : "خروج از مرکز"}</summary>
      <ActionForm action={leaveOrganizationAction} className="mt-3 space-y-3 rounded-xl bg-surface p-3 ring-1 ring-line-soft">
        <input type="hidden" name="organizationId" value={organizationId} />
        {pending ? null : (
          <>
            <p className="text-sm leading-7 text-ink-muted">
              دسترسی شما به پرونده‌ها و نوبت‌های این مرکز همین حالا قطع می‌شود. پرونده‌هایی که ثبت کرده‌اید در مرکز می‌مانند و مدیر مرکز نوبت‌های آینده‌ی شما را
              به درمانگر دیگری می‌دهد. هر وقت خواستید، می‌توانید دوباره درخواست عضویت بدهید.
            </p>
            <TextAreaField label="دلیل (اختیاری)" name="note" rows={2} hint="برای مدیر مرکز فرستاده می‌شود." />
          </>
        )}
        <ConfirmCheck>{pending ? "درخواست عضویت را لغو می‌کنم." : "از این مرکز خارج می‌شوم."}</ConfirmCheck>
        <SubmitButton name="leave" value="1" variant="danger">
          {pending ? "لغو درخواست" : "خروج از مرکز"}
        </SubmitButton>
        <FormMessage />
      </ActionForm>
    </details>
  );
}
