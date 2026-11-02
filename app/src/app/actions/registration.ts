"use server";

import { redirect } from "next/navigation";
import type { z } from "zod";
import { createSession } from "@/modules/auth/service";
import { registerClinician, registerClinicianInput } from "@/modules/memberships/service";
import { registerOrganization, registerOrganizationInput } from "@/modules/organizations/service";
import { getDb } from "@/shared/db/client";
import { errors, type ErrorDetail } from "@/shared/errors/app-error";
import { formToObject, runAction, type ActionState } from "@/shared/http/action";
import { setSessionCookie } from "@/shared/http/request";

const MISMATCH: ErrorDetail = { field: "passwordRepeat", rule: "match", message: "تکرار رمز با رمز عبور یکسان نیست." };

/**
 * When the password repeat does not match, still validate the whole form so every
 * problem is reported at once next to its own field.
 */
function assertPasswordsMatch(fd: FormData, schema: z.ZodType, input: unknown) {
  if (fd.get("account.password") === fd.get("passwordRepeat")) return;
  const r = schema.safeParse(input);
  const details = r.success ? [] : ((errors.fromZod(r.error).details as ErrorDetail[]) ?? []);
  throw errors.validation([...details, MISMATCH]);
}

async function signIn(userId: string, meta: { ip: string | null; userAgent: string | null }, activeOrganizationId: string | null = null) {
  const session = await createSession(getDb(), { userId, ip: meta.ip, userAgent: meta.userAgent, activeOrganizationId });
  await setSessionCookie(session.token, session.expiresAt);
}

export async function registerOrganizationAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const data = formToObject(fd) as { organization?: object; account?: object };
  const input = { organization: data.organization ?? {}, admin: data.account ?? {} };
  const { state } = await runAction(
    async (_ctx, meta) => {
      assertPasswordsMatch(fd, registerOrganizationInput, input);
      const { userId } = await registerOrganization(input, meta);
      await signIn(userId, meta);
    },
    { auth: false },
  );
  if (state?.ok) redirect("/dashboard");
  // The service names the account "admin"; the form calls it "account".
  if (state?.fieldErrors) {
    state.fieldErrors = Object.fromEntries(
      Object.entries(state.fieldErrors).map(([k, v]) => [k.replace(/^admin\./, "account."), v]),
    );
  }
  return state;
}

export async function registerClinicianAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const data = formToObject(fd);
  const input = {
    account: data.account ?? {},
    profile: { activityAreas: [], ...(data.profile as object) },
    organizationId: data.organizationId || null,
    newCenter: data.newCenter ?? null,
  };
  const { state } = await runAction(
    async (_ctx, meta) => {
      assertPasswordsMatch(fd, registerClinicianInput, input);
      const { userId, ownOrganizationId } = await registerClinician(input, meta);
      // A center the therapist registered is usable at once: open it.
      await signIn(userId, meta, ownOrganizationId);
    },
    { auth: false },
  );
  if (state?.ok) redirect("/dashboard");
  return state;
}
