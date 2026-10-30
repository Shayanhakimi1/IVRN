"use client";

import { updateAssessmentPolicyAction } from "@/app/actions/settings";
import { ActionForm, FormMessage, SubmitButton, TextField } from "@/ui/form";

/** «سیاست‌های ارزیابی» (prototype settings): when an active episode is due for reassessment. */
export function AssessmentPolicyForm({ reassessmentIntervalDays }: { reassessmentIntervalDays: number }) {
  return (
    <ActionForm action={updateAssessmentPolicyAction} className="flex flex-wrap items-end gap-3">
      <TextField
        label="فاصله‌ی ارزیابی مجدد (روز)"
        name="reassessmentIntervalDays"
        type="number"
        min={3}
        max={180}
        ltr
        defaultValue={String(reassessmentIntervalDays)}
        hint="از آخرین ارزیابی نهایی (یا شروع دوره)؛ پس از آن دوره در «نیازمند پیگیری» داشبورد می‌آید."
        className="w-72"
      />
      <SubmitButton>ذخیره</SubmitButton>
      <FormMessage />
    </ActionForm>
  );
}
