"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { createEpisode, deleteEpisode, updateEpisode } from "@/modules/episodes/service";
import { createPatient, deletePatient, updatePatientRecord } from "@/modules/patients/service";
import { formToObject, runAction, type ActionState } from "@/shared/http/action";

export async function createPatientAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const data = formToObject(fd) as { patient?: object; owner?: object; ownerId?: string };
  const owners = data.ownerId ? [{ ownerId: data.ownerId, isPrimary: true }] : [{ owner: data.owner ?? {}, isPrimary: true }];
  const { state, result } = await runAction((ctx) =>
    createPatient(ctx, { patient: data.patient ?? {}, owners, confirmNew: fd.get("confirmNew") === "on" }),
  );
  if (state?.ok && result) redirect(`/patients/${result.id}`);
  // Map service paths ("owners.0.owner.mobile") back to form names ("owner.mobile").
  if (state?.fieldErrors) {
    state.fieldErrors = Object.fromEntries(
      Object.entries(state.fieldErrors).map(([k, v]) => [k.replace(/^owners\.\d+\.owner\./, "owner."), v]),
    );
  }
  return state;
}

export async function createEpisodeAction(patientId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const data = formToObject(fd);
  // §6.1 «بیماری‌های همراه»: checked items plus «سایر» entries separated by «،» or a comma.
  const other = String(fd.get("comorbiditiesOther") ?? "")
    .split(/[،,]/)
    .map((s) => s.trim())
    .filter(Boolean);
  data.comorbidities = [...fd.getAll("comorbidities[]").map(String).filter(Boolean), ...other];
  delete data.comorbiditiesOther;
  const { state, result } = await runAction((ctx) => createEpisode(ctx, patientId, data));
  // Legacy «ثبت و تعیین وقت»: straight to booking.
  if (state?.ok && result) redirect(`/episodes/${result.id}#booking`);
  return state;
}

/** «مطمئنم؛ حذف شود» must be ticked; the browser checks it too, this covers a missing tick. */
const unconfirmed = (fd: FormData): ActionState =>
  fd.get("confirm") === "yes" ? null : { ok: false, message: "برای حذف، گزینه‌ی «مطمئنم؛ حذف شود» را بزنید.", fieldErrors: { confirm: "تأیید حذف لازم است." } };

export async function deleteEpisodeAction(episodeId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const refused = unconfirmed(fd);
  if (refused) return refused;
  const { state, result } = await runAction((ctx) => deleteEpisode(ctx, episodeId, { reason: fd.get("reason") }));
  if (state?.ok && result) redirect(`/patients/${result.patientId}?tab=episodes&deleted=episode`);
  return state;
}

export async function deletePatientAction(patientId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const refused = unconfirmed(fd);
  if (refused) return refused;
  const { state } = await runAction((ctx) => deletePatient(ctx, patientId, { reason: fd.get("reason") }));
  if (state?.ok) redirect("/patients?deleted=1");
  return state;
}

export async function updateEpisodeStatusAction(episodeId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const data = formToObject(fd);
  const { state } = await runAction((ctx) => updateEpisode(ctx, episodeId, data));
  if (state?.ok) {
    refresh();
    return { ok: true, message: data.status === "active" && data.reopen ? "دوره دوباره باز شد." : "وضعیت دوره به‌روز شد." };
  }
  return state;
}

export async function updatePatientAction(patientId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  // keepEmpty: clearing an optional field must clear it, not keep the old value.
  const data = formToObject(fd, { keepEmpty: true }) as { patient?: object; owner?: object; ownerId?: string };
  const { state } = await runAction((ctx) =>
    updatePatientRecord(ctx, patientId, { patient: data.patient ?? {}, owner: data.owner, ownerId: data.ownerId || undefined }),
  );
  if (state?.ok) redirect(`/patients/${patientId}?saved=1`);
  // Patient fields are validated without the "patient." prefix the form uses.
  if (state?.fieldErrors) {
    state.fieldErrors = Object.fromEntries(
      Object.entries(state.fieldErrors).map(([k, v]) => [k.startsWith("owner.") || k.startsWith("patient.") ? k : `patient.${k}`, v]),
    );
  }
  return state;
}
