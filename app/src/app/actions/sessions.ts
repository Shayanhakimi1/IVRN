"use server";

import { refresh } from "next/cache";
import { deleteHomeExercise, prescribeHomeExercise, stopHomeExercise } from "@/modules/sessions/home-exercises";
import { recordSessionMeasurement, withdrawSessionMeasurement } from "@/modules/sessions/measurements";
import {
  addModality,
  cancelSession,
  deleteModality,
  finalizeSession,
  listDayBookings,
  recordSession,
  rescheduleSession,
  scheduleSeries,
  scheduleSession,
  updateModality,
} from "@/modules/sessions/service";
import { formatJalali, toFaDigits } from "@/shared/dates/jalali";
import { formToObject, runAction, type ActionState } from "@/shared/http/action";

const done = (message: string): ActionState => {
  refresh();
  return { ok: true, message };
};

/** Legacy «تداخل زمان مورد تایید است» checkbox → an audited override reason. */
function bookingInput(fd: FormData) {
  const data = formToObject(fd);
  if (fd.get("confirmOverlap") === "on" && !data.overrideReason) data.overrideReason = "تداخل زمان مورد تایید است";
  return data;
}

export async function scheduleSessionAction(episodeId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const { state } = await runAction((ctx) => scheduleSession(ctx, episodeId, bookingInput(fd)));
  return state?.ok ? done("نوبت ثبت شد.") : state;
}

/** «نوبت‌دهی سری»: several sessions on chosen weekdays in one go. */
export async function scheduleSeriesAction(episodeId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const { state, result } = await runAction((ctx) => scheduleSeries(ctx, episodeId, formToObject(fd)));
  if (!state?.ok || !result) return state;
  const skipped = result.skipped.length ? `؛ ${toFaDigits(result.skipped.length)} تاریخ دارای تداخل رد شد` : "";
  return done(`${toFaDigits(result.dates.length)} نوبت ثبت شد (از ${formatJalali(result.dates[0])} تا ${formatJalali(result.dates.at(-1))})${skipped}.`);
}

/** «وقت‌های ثبت‌شده در این تاریخ» for the booking form (called when the date changes). */
export async function dayBookingsAction(episodeId: string, date: string) {
  const { state, result } = await runAction((ctx) => listDayBookings(ctx, episodeId, date));
  return state?.ok ? (result ?? null) : null;
}

export async function rescheduleSessionAction(sessionId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const { state } = await runAction((ctx) => rescheduleSession(ctx, sessionId, bookingInput(fd)));
  return state?.ok ? done("زمان نوبت تغییر کرد.") : state;
}

export async function cancelSessionAction(sessionId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const { state } = await runAction((ctx) => cancelSession(ctx, sessionId, formToObject(fd)));
  return state?.ok ? done(fd.get("kind") === "no_show" ? "عدم مراجعه ثبت شد." : fd.get("wholeSeries") === "on" ? "این نوبت و نوبت‌های بعدی سری لغو شد." : "نوبت لغو شد.") : state;
}

export async function recordSessionAction(sessionId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const data = formToObject(fd, { keepEmpty: true });
  // Unchecked checkboxes are absent from the form data; they mean "false".
  data.needsComprehensiveAssessment = fd.get("needsComprehensiveAssessment") === "on";
  if (fd.has("markCompletedField")) data.markCompleted = fd.get("markCompleted") === "on";
  for (const k of ["startedTime", "endedTime", "amendReason"]) if (data[k] === "") delete data[k];
  const { state } = await runAction((ctx) => recordSession(ctx, sessionId, data));
  return state?.ok ? done("جلسه ذخیره شد.") : state;
}

export async function finalizeSessionAction(sessionId: string): Promise<ActionState> {
  const { state } = await runAction((ctx) => finalizeSession(ctx, sessionId));
  return state?.ok ? done("جلسه نهایی شد.") : state;
}

export async function addModalityAction(sessionId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const { state } = await runAction((ctx) => addModality(ctx, sessionId, formToObject(fd)));
  return state?.ok ? done("خدمت اضافه شد.") : state;
}

export async function updateModalityAction(modalityId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const { state } = await runAction((ctx) => updateModality(ctx, modalityId, formToObject(fd)));
  return state?.ok ? done("خدمت ذخیره شد.") : state;
}

export async function deleteModalityAction(modalityId: string): Promise<ActionState> {
  const { state } = await runAction((ctx) => deleteModality(ctx, modalityId));
  return state?.ok ? done("خدمت حذف شد.") : state;
}

export async function addSessionMeasurementAction(sessionId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const { state } = await runAction((ctx) => recordSessionMeasurement(ctx, sessionId, formToObject(fd)));
  return state?.ok ? done("اندازه‌گیری ثبت شد و به روند بهبود اضافه شد.") : state;
}

export async function withdrawSessionMeasurementAction(measurementId: string): Promise<ActionState> {
  const { state } = await runAction((ctx) => withdrawSessionMeasurement(ctx, measurementId));
  return state?.ok ? done("اندازه‌گیری کنار گذاشته شد؛ در تاریخچه می‌ماند.") : state;
}

export async function prescribeExerciseAction(episodeId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const { state } = await runAction((ctx) => prescribeHomeExercise(ctx, episodeId, formToObject(fd)));
  return state?.ok ? done("تمرین تجویز شد.") : state;
}

export async function deleteExerciseAction(exerciseId: string): Promise<ActionState> {
  const { state } = await runAction((ctx) => deleteHomeExercise(ctx, exerciseId));
  return state?.ok ? done("تمرین حذف شد.") : state;
}

export async function stopExerciseAction(exerciseId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const { state } = await runAction((ctx) => stopHomeExercise(ctx, exerciseId, formToObject(fd)));
  return state?.ok ? done("تمرین متوقف شد.") : state;
}
