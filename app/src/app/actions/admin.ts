"use server";

import { refresh } from "next/cache";
import { decideClinician, manageAccount } from "@/modules/accounts/service";
import { createMemberAccount, decideMembership } from "@/modules/memberships/service";
import { decideOrganization } from "@/modules/organizations/service";
import { formToObject, runAction, type ActionState } from "@/shared/http/action";

export async function decideOrganizationAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { organizationId, ...input } = formToObject(fd) as { organizationId?: string };
  const { state } = await runAction((ctx) => decideOrganization(ctx, organizationId ?? "", input));
  if (state?.ok) {
    refresh();
    return { ok: true, message: "تصمیم ثبت شد." };
  }
  return state;
}

export async function decideClinicianAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { userId, ...input } = formToObject(fd) as { userId?: string };
  const { state } = await runAction((ctx) => decideClinician(ctx, userId ?? "", input));
  if (state?.ok) {
    refresh();
    return { ok: true, message: "تصمیم ثبت شد." };
  }
  return state;
}

export async function manageAccountAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { userId, ...input } = formToObject(fd) as { userId?: string; action?: string };
  const { state, result } = await runAction((ctx) => manageAccount(ctx, userId ?? "", input));
  if (state?.ok && result) {
    refresh();
    const done = { suspend: "حساب تعلیق شد.", reactivate: "حساب دوباره فعال شد.", delete: "حساب حذف شد." }[input.action as "suspend"] ?? "انجام شد.";
    const orphan = result.centersWithoutAdmin.length
      ? ` این مراکز دیگر مدیر فعال ندارند: ${result.centersWithoutAdmin.join("، ")}. از «تأیید مراکز» برایشان حساب مدیر بسازید.`
      : "";
    return { ok: true, message: done + orphan };
  }
  return state;
}

export async function decideMembershipAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { membershipId, facilityIds, ...input } = formToObject(fd) as { membershipId?: string; facilityIds?: string[] };
  const scope = fd.get("scope");
  const { state } = await runAction((ctx) =>
    decideMembership(ctx, membershipId ?? "", {
      ...input,
      // "all" clears the facility restriction; "selected" applies the ticked facilities.
      facilityIds: scope === "all" ? [] : scope === "selected" ? (facilityIds ?? []) : undefined,
    }),
  );
  if (state?.ok) {
    refresh();
    return { ok: true, message: "عضویت به‌روز شد." };
  }
  return state;
}

/** A center admin (or the platform admin for a given center) creates an account; the set-password link is shown once. */
export async function createMemberAccountAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const data = formToObject(fd) as Record<string, unknown>;
  if (fd.get("scope") !== "selected") data.facilityIds = [];
  delete data.scope;
  const { state, result } = await runAction((ctx) => createMemberAccount(ctx, data));
  if (state?.ok && result) {
    refresh();
    return { ok: true, message: "حساب ساخته شد.", extra: { url: result.setPasswordUrl, expiresAt: result.expiresAt.toISOString() } };
  }
  return state;
}
