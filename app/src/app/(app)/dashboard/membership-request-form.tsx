"use client";

import { requestMembershipAction } from "@/app/actions/auth";
import { ActionForm, FormMessage, SelectField, SubmitButton } from "@/ui/form";

export function MembershipRequestForm({ centers }: { centers: { value: string; label: string }[] }) {
  return (
    <ActionForm action={requestMembershipAction} className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <SelectField label="مرکز محل کار" name="organizationId" options={centers} required className="min-w-64 flex-1" />
        <SubmitButton>ارسال درخواست</SubmitButton>
      </div>
      <FormMessage />
    </ActionForm>
  );
}
