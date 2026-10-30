"use client";

import { useState } from "react";
import { updateEpisodeStatusAction } from "@/app/actions/clinical";
import { ActionForm, FormMessage, JalaliDateField, SubmitButton, TextAreaField } from "@/ui/form";
import { options } from "@/ui/labels";

export function EpisodeStatusForm({ episodeId, status, today }: { episodeId: string; status: string; today: string }) {
  const [next, setNext] = useState("");
  const choices = options("episodeStatus").filter((o) => o.value !== status);
  return (
    <ActionForm action={updateEpisodeStatusAction.bind(null, episodeId)} className="space-y-4">
      <FormMessage />
      <div data-field="status" role="radiogroup" aria-label="وضعیت جدید" className="flex flex-wrap gap-2">
        {choices.map((o) => (
          <label key={o.value} className="choice-chip">
            <input type="radio" name="status" value={o.value} className="sr-only" onChange={() => setNext(o.value)} />
            <span aria-hidden className="choice-chip-box rounded-full" />
            {o.label}
          </label>
        ))}
      </div>
      {next ? (
        <div className="reveal grid gap-4 sm:grid-cols-3">
          {next === "discharged" ? (
            <>
              <JalaliDateField label="تاریخ پایان دوره" name="endDate" required defaultIso={today} />
              <TextAreaField label="دلیل ترخیص" name="dischargeReason" required rows={2} className="sm:col-span-2" />
            </>
          ) : (
            <TextAreaField label="دلیل تغییر وضعیت" name="statusReason" required rows={2} className="sm:col-span-3" />
          )}
        </div>
      ) : null}
      {next ? <SubmitButton variant={next === "discharged" ? "danger" : "primary"}>{next === "discharged" ? "ترخیص بیمار" : "ثبت تغییر وضعیت"}</SubmitButton> : null}
    </ActionForm>
  );
}
