"use server";

import { refresh } from "next/cache";
import { createFacility, updateAssessmentPolicy, updateCurrentOrganization, updateFacility } from "@/modules/organizations/service";
import { formToObject, runAction, type ActionState } from "@/shared/http/action";

export async function updateOrganizationAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const data = formToObject(fd, { keepEmpty: true }) as { organization?: Record<string, unknown> };
  // Unchecking every activity area must be reported, not silently ignored.
  const input = { ...data.organization, activityAreas: data.organization?.activityAreas ?? [] };
  const { state } = await runAction((ctx) => updateCurrentOrganization(ctx, input));
  if (state?.ok) {
    refresh();
    return { ok: true, message: "مشخصات مرکز ذخیره شد." };
  }
  // Service paths are relative to the organization; the form prefixes them.
  if (state?.fieldErrors) {
    state.fieldErrors = Object.fromEntries(Object.entries(state.fieldErrors).map(([k, v]) => [`organization.${k}`, v]));
  }
  return state;
}

export async function createFacilityAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { state } = await runAction((ctx) => createFacility(ctx, formToObject(fd)));
  if (state?.ok) {
    refresh();
    return { ok: true, message: "شعبه اضافه شد." };
  }
  return state;
}

export async function updateFacilityAction(facilityId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const { state } = await runAction((ctx) => updateFacility(ctx, facilityId, formToObject(fd, { keepEmpty: true })));
  if (state?.ok) {
    refresh();
    return { ok: true, message: "شعبه ذخیره شد." };
  }
  return state;
}

export async function updateAssessmentPolicyAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { state } = await runAction((ctx) => updateAssessmentPolicy(ctx, formToObject(fd)));
  if (state?.ok) {
    refresh();
    return { ok: true, message: "سیاست ارزیابی ذخیره شد." };
  }
  return state;
}
