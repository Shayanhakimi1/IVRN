"use client";

import { updatePatientAction } from "@/app/actions/clinical";
import { ActionForm, FormMessage, SubmitButton } from "@/ui/form";
import { PatientFields, type PatientDefaults } from "../../new/patient-form";

export function PatientEditForm({ patientId, ownerId, defaults }: { patientId: string; ownerId: string | null; defaults: PatientDefaults }) {
  return (
    <ActionForm action={updatePatientAction.bind(null, patientId)} className="space-y-6">
      <FormMessage />
      {ownerId ? <input type="hidden" name="ownerId" value={ownerId} /> : null}
      <PatientFields defaults={defaults} />
      <p className="text-xs text-ink-muted">ذخیره‌ی تغییرات با نام شما و زمان در ممیزی پرونده ثبت می‌شود.</p>
      <SubmitButton>ذخیره تغییرات</SubmitButton>
    </ActionForm>
  );
}
