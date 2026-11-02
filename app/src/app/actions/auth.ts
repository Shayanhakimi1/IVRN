"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { recordAudit } from "@/modules/audit/service";
import { login, revokeSession, setActiveOrganization } from "@/modules/auth/service";
import { leaveOrganization, requestMembership } from "@/modules/memberships/service";
import { addOwnCenter } from "@/modules/organizations/service";
import { getDb } from "@/shared/db/client";
import { errors } from "@/shared/errors/app-error";
import { formToObject, runAction, type ActionState } from "@/shared/http/action";
import { clearSessionCookie, getAuthContext, getRequestMeta, getSessionToken, setSessionCookie } from "@/shared/http/request";

export async function loginAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { state } = await runAction(
    async (_ctx, meta) => {
      const { token, expiresAt } = await login(formToObject(fd), meta);
      await setSessionCookie(token, expiresAt);
    },
    { auth: false },
  );
  if (state?.ok) redirect("/dashboard");
  return state;
}

export async function logoutAction(): Promise<void> {
  const ctx = await getAuthContext();
  const meta = await getRequestMeta();
  await revokeSession(await getSessionToken());
  await clearSessionCookie();
  if (ctx) {
    await recordAudit(getDb(), {
      action: "auth.logout",
      actorUserId: ctx.userId,
      organizationId: ctx.organizationId,
      requestId: meta.requestId,
      ip: meta.ip,
    });
  }
  redirect("/login");
}

export async function switchOrganizationAction(fd: FormData): Promise<void> {
  const { state } = await runAction((ctx) => setActiveOrganization(ctx, String(fd.get("organizationId") ?? "")));
  if (state?.ok) redirect("/dashboard");
}

export async function requestMembershipAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { state } = await runAction((ctx) => requestMembership(ctx, String(fd.get("organizationId") ?? "")));
  if (state?.ok) {
    refresh();
    return { ok: true, message: "درخواست عضویت ثبت شد و پس از تأیید مدیر مرکز فعال می‌شود." };
  }
  return state;
}

/** «خروج از مرکز»: the member leaves (or withdraws a pending request). */
export async function leaveOrganizationAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { organizationId, ...input } = formToObject(fd) as { organizationId?: string };
  const { state } = await runAction((ctx) => {
    if (fd.get("confirm") !== "on") throw errors.validation([{ field: "confirm", rule: "required" }], "برای ادامه، تیک تأیید را بزنید.");
    return leaveOrganization(ctx, organizationId ?? "", input);
  });
  if (state?.ok) {
    refresh();
    return { ok: true, message: "از مرکز خارج شدید. هر وقت خواستید، می‌توانید دوباره درخواست عضویت بدهید." };
  }
  return state;
}

/** «افزودن مرکز»: a center not in Pet Physio, usable at once with the therapist as its admin. */
export async function addOwnCenterAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const data = formToObject(fd) as { newCenter?: object };
  const { state } = await runAction(async (ctx) => {
    const { organizationId } = await addOwnCenter(ctx, data.newCenter ?? {});
    await setActiveOrganization(ctx, organizationId);
  });
  if (state?.ok) redirect("/dashboard");
  return state;
}
