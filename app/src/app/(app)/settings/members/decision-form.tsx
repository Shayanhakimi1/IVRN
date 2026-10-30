"use client";

import { useState } from "react";
import { decideMembershipAction } from "@/app/actions/admin";
import { ActionForm, FormMessage, SelectField, SubmitButton, useFormCtx } from "@/ui/form";
import { LABELS } from "@/ui/labels";

function DisableButton() {
  const { pending } = useFormCtx();
  return (
    <button type="submit" name="action" value="disable" disabled={pending} className="btn btn-ghost-danger">
      غیرفعال‌سازی
    </button>
  );
}

export function MembershipDecisionForm(props: {
  membershipId: string;
  status: string;
  roleCode: string;
  facilities: { value: string; label: string }[];
  assignableRoles?: string[];
  /** «حذف پرونده و دوره درمان» as the admin set it; omitted when the viewer cannot change it. */
  deleteGrant?: { value: "default" | "yes" | "no"; byDefault: boolean };
}) {
  const [scope, setScope] = useState<"keep" | "all" | "selected">("keep");
  const roles = Object.entries(LABELS.role)
    .filter(([code]) => !props.assignableRoles || props.assignableRoles.includes(code))
    .map(([value, label]) => ({ value, label }));

  return (
    <ActionForm action={decideMembershipAction} className="space-y-3">
      <input type="hidden" name="membershipId" value={props.membershipId} />
      <div className="flex flex-wrap items-end gap-3">
        <SelectField label="نقش" name="roleCode" options={roles} defaultValue={props.roleCode} placeholder="انتخاب نقش" className="min-w-48" />
        {props.facilities.length > 1 ? (
          <div data-field="scope" className="min-w-48">
            <label htmlFor={`scope-${props.membershipId}`} className="mb-1.5 block text-sm font-medium text-ink-soft">
              دسترسی شعبه
            </label>
            <select
              id={`scope-${props.membershipId}`}
              name="scope"
              value={scope}
              onChange={(e) => setScope(e.target.value as typeof scope)}
              className="w-full cursor-pointer rounded-[10px] border border-line-control bg-white px-3.5 py-2.5 text-[15px]"
            >
              <option value="keep">بدون تغییر</option>
              <option value="all">همه شعبه‌ها</option>
              <option value="selected">شعبه‌های انتخابی</option>
            </select>
          </div>
        ) : null}
        {props.deleteGrant ? (
          <SelectField
            label="حذف پرونده و دوره درمان"
            name="canDeleteRecords"
            options={[
              { value: "default", label: props.deleteGrant.byDefault ? "پیش‌فرض (درمانگر سیار/غیرمقیم: دارد)" : "پیش‌فرض (ندارد)" },
              { value: "yes", label: "اجازه دارد" },
              { value: "no", label: "اجازه ندارد" },
            ]}
            defaultValue={props.deleteGrant.value}
            className="min-w-56"
          />
        ) : null}
        <div className="flex flex-wrap gap-2">
          {props.status !== "active" ? (
            <SubmitButton name="action" value="approve">
              تأیید و فعال‌سازی
            </SubmitButton>
          ) : (
            <SubmitButton name="action" value="update" variant="secondary">
              ذخیره تغییرات
            </SubmitButton>
          )}
          {props.status !== "disabled" ? <DisableButton /> : null}
        </div>
      </div>
      {scope === "selected" ? (
        <div data-field="facilityIds" className="reveal flex flex-wrap gap-2">
          {props.facilities.map((f) => (
            <label key={f.value} className="choice-chip">
              <input type="checkbox" name="facilityIds[]" value={f.value} className="sr-only" />
              <span aria-hidden className="choice-chip-box" />
              {f.label}
            </label>
          ))}
        </div>
      ) : null}
      <FormMessage />
    </ActionForm>
  );
}
