"use client";

import { manageAccountAction } from "@/app/actions/admin";
import { ConfirmCheck } from "@/ui/assessment/editors";
import { ActionForm, FormMessage, SubmitButton, TextAreaField } from "@/ui/form";

/** «تعلیق یا حذف حساب»: rare and serious, so it sits behind a disclosure on every account. */
export function AccountManageForm({ userId, suspended }: { userId: string; suspended: boolean }) {
  return (
    <details className="group rounded-2xl bg-surface p-1 ring-1 ring-line-soft">
      <summary className="flex cursor-pointer list-none items-center justify-between rounded-xl px-3 py-2 text-sm font-semibold text-ink-soft hover:bg-surface-sunk">
        {suspended ? "فعال‌سازی دوباره یا حذف حساب" : "تعلیق یا حذف حساب"}
        <svg aria-hidden viewBox="0 0 16 16" className="size-4 transition-transform duration-200 group-open:rotate-180">
          <path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </summary>
      <ActionForm action={manageAccountAction} className="space-y-3 px-3 pb-3 pt-2">
        <input type="hidden" name="userId" value={userId} />
        <TextAreaField label="دلیل" name="note" rows={2} hint="برای تعلیق و حذف الزامی است و در گزارش ممیزی ثبت می‌شود." />
        <p className="text-sm leading-7 text-ink-muted">
          تعلیق: ورود این شخص تا فعال‌سازی دوباره بسته می‌شود و همه‌ی نشست‌هایش همین حالا تمام می‌شود. حذف: حساب، عضویت‌ها و مدارکش برای همیشه حذف می‌شود و نام
          کاربری، ایمیل و موبایلش آزاد می‌شود؛ پرونده‌هایی که ثبت کرده با نام او در مرکز می‌مانند.
        </p>
        <ConfirmCheck>برای حذف: می‌دانم که حذف حساب برگشت ندارد.</ConfirmCheck>
        <div className="flex flex-wrap gap-2">
          {suspended ? (
            <SubmitButton name="action" value="reactivate" variant="secondary">
              فعال‌سازی دوباره
            </SubmitButton>
          ) : (
            <SubmitButton name="action" value="suspend" variant="ghost-danger">
              تعلیق حساب
            </SubmitButton>
          )}
          <SubmitButton name="action" value="delete" variant="danger">
            حذف حساب
          </SubmitButton>
        </div>
        <FormMessage />
      </ActionForm>
    </details>
  );
}
