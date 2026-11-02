"use client";

import { decideClinicianAction } from "@/app/actions/admin";
import { ActionForm, FormMessage, SubmitButton, TextAreaField, useFormCtx } from "@/ui/form";

function RejectButton({ value, children }: { value: string; children: string }) {
  const { pending } = useFormCtx();
  return (
    <button type="submit" name="decision" value={value} disabled={pending} className="btn btn-ghost-danger">
      {children}
    </button>
  );
}

function DecisionFields({ userId, status }: { userId: string; status: string }) {
  return (
    <ActionForm action={decideClinicianAction} className="space-y-3">
      <input type="hidden" name="userId" value={userId} />
      <TextAreaField label="یادداشت تصمیم" name="note" rows={2} hint="برای رد یا تعلیق، نوشتن دلیل الزامی است. درمانگر این یادداشت را می‌بیند." />
      <div className="flex flex-wrap gap-2">
        {status !== "approved" ? (
          <SubmitButton name="decision" value="approve">
            تأیید درمانگر
          </SubmitButton>
        ) : null}
        {status === "pending" ? <RejectButton value="reject">رد درخواست</RejectButton> : null}
        {status === "approved" ? <RejectButton value="suspend">تعلیق حساب</RejectButton> : null}
      </div>
      <FormMessage />
    </ActionForm>
  );
}

/** Same pattern as the center decision: open while pending, behind a disclosure once decided. */
export function ClinicianDecisionForm({ userId, status }: { userId: string; status: string }) {
  if (status === "pending") return <DecisionFields userId={userId} status={status} />;
  return (
    <details className="group rounded-2xl bg-surface p-1 ring-1 ring-line-soft">
      <summary className="flex cursor-pointer list-none items-center justify-between rounded-xl px-3 py-2 text-sm font-semibold text-ink-soft hover:bg-surface-sunk">
        {status === "approved" ? "تعلیق این درمانگر" : "تأیید دوباره‌ی این درمانگر"}
        <svg aria-hidden viewBox="0 0 16 16" className="size-4 transition-transform duration-200 group-open:rotate-180">
          <path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </summary>
      <div className="px-3 pb-3 pt-2">
        <DecisionFields userId={userId} status={status} />
      </div>
    </details>
  );
}
