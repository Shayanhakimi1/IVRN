"use client";

import { useState } from "react";
import { createMemberAccountAction } from "@/app/actions/admin";
import { ActionForm, FormMessage, SelectField, SubmitButton, TextField } from "./form";
import { LABELS } from "./labels";
import { IssuedPasswordLink } from "./reset-link";

type Option = { value: string; label: string };

/** Facility scope lives inside the form so a successful create resets it with the fields. */
function ScopeFields({ facilities }: { facilities: Option[] }) {
  const [scope, setScope] = useState<"all" | "selected">("all");
  if (facilities.length < 2) return null;
  return (
    <div className="sm:col-span-full">
      <fieldset data-field="facilityIds">
        <legend className="mb-2 text-sm font-medium text-ink-soft">دسترسی شعبه</legend>
        <div className="flex flex-wrap gap-2">
          {(["all", "selected"] as const).map((v) => (
            <label key={v} className="choice-chip">
              <input type="radio" name="scope" value={v} checked={scope === v} onChange={() => setScope(v)} className="sr-only" />
              <span aria-hidden className="choice-chip-box" />
              {v === "all" ? "همه شعبه‌ها" : "شعبه‌های انتخابی"}
            </label>
          ))}
        </div>
        {scope === "selected" ? (
          <div className="reveal mt-3 flex flex-wrap gap-2">
            {facilities.map((f) => (
              <label key={f.value} className="choice-chip">
                <input type="checkbox" name="facilityIds[]" value={f.value} className="sr-only" />
                <span aria-hidden className="choice-chip-box" />
                {f.label}
              </label>
            ))}
          </div>
        ) : null}
      </fieldset>
    </div>
  );
}

/**
 * A center admin creates an account (e.g. a surgeon of the hospital who refers patients).
 * No password is chosen here: the person sets it with the one-time link.
 */
export function CreateAccountForm({
  roles,
  defaultRole = "referrer",
  facilities = [],
  organizationId,
}: {
  roles?: string[];
  defaultRole?: string;
  facilities?: Option[];
  /** Platform admin only: the center the account belongs to. */
  organizationId?: string;
}) {
  const roleOptions = Object.entries(LABELS.role)
    .filter(([code]) => !roles || roles.includes(code))
    .map(([value, label]) => ({ value, label }));
  return (
    <ActionForm action={createMemberAccountAction} resetOnSuccess className="space-y-4">
      {organizationId ? <input type="hidden" name="organizationId" value={organizationId} /> : null}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <TextField label="نام و نام خانوادگی" name="fullName" required autoComplete="off" />
        <TextField label="نام کاربری" name="username" required ltr autoComplete="off" hint="حروف انگلیسی، عدد، نقطه یا خط تیره" />
        <SelectField label="نقش" name="roleCode" required options={roleOptions} defaultValue={defaultRole} />
        <TextField label="شماره همراه" name="mobile" required ltr inputMode="tel" placeholder="09xxxxxxxxx" />
        <TextField label="ایمیل" name="email" ltr inputMode="email" />
        <ScopeFields facilities={facilities} />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton>ساخت حساب</SubmitButton>
        <FormMessage />
      </div>
      <IssuedPasswordLink title="حساب ساخته شد؛ لینک تعیین رمز را به خود کاربر بدهید" />
    </ActionForm>
  );
}
