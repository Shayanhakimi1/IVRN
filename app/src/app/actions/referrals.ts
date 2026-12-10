"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { checkClinicalImage, type Upload } from "@/modules/files/service";
import { acceptReferral, addReferralImage, cancelReferral, createReferral, declineReferral, scheduleReferralFollowup } from "@/modules/referrals/service";
import { AppError, errors, isAppError } from "@/shared/errors/app-error";
import { formToObject, runAction, type ActionState } from "@/shared/http/action";

const MB = 1024 * 1024;
const MAX_IMAGE = 15 * MB;
const MAX_TOTAL = 30 * MB;

/** The «تصویربرداری تشخیصی» rows of the referral form: images.N.file / .kind / .caption / .takenOn. */
async function readImageRows(fd: FormData) {
  const rows: { index: string; upload: Upload; meta: Record<string, string> }[] = [];
  let total = 0;
  for (const [key, value] of fd.entries()) {
    const m = /^images\.(\d+)\.file$/.exec(key);
    if (!m || !(value instanceof File) || value.size === 0) continue;
    const field = `images.${m[1]}.file`;
    if (value.size > MAX_IMAGE) throw errors.validation([{ field, rule: "size", message: "حجم هر تصویر حداکثر ۱۵ مگابایت است." }]);
    total += value.size;
    if (total > MAX_TOTAL) throw errors.validation([{ field, rule: "size", message: "مجموع تصاویر بیش از ۳۰ مگابایت است؛ بقیه را بعد از ارسال، از صفحه‌ی ارجاع اضافه کنید." }]);
    const upload = { name: value.name, bytes: new Uint8Array(await value.arrayBuffer()) };
    try {
      checkClinicalImage(upload);
    } catch (e) {
      // Report the problem under this row's file picker, not a generic "file" field.
      const detail = isAppError(e) && Array.isArray(e.details) ? e.details[0] : null;
      if (detail) throw errors.validation([{ field, rule: "file", message: String(detail.message) }]);
      throw e;
    }
    const meta: Record<string, string> = {};
    for (const k of ["kind", "caption", "takenOn"]) {
      const v = fd.get(`images.${m[1]}.${k}`);
      if (typeof v === "string" && v.trim() !== "") meta[k] = v;
    }
    if (!meta.kind) throw errors.validation([{ field: `images.${m[1]}.kind`, rule: "required", message: "نوع تصویربرداری را انتخاب کنید." }]);
    rows.push({ index: m[1], upload, meta });
  }
  return rows;
}

/** Creates the referral, then attaches its images (all checked before anything is created). */
export async function createReferralAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const data = formToObject(fd) as Record<string, unknown>;
  delete data.images;
  const { state, result } = await runAction(async (ctx) => {
    const images = await readImageRows(fd);
    const r = await createReferral(ctx, data);
    let failed = 0;
    for (const img of images) {
      try {
        await addReferralImage(ctx, r.id, img.upload, img.meta);
      } catch (e) {
        if (!(e instanceof AppError)) throw e;
        failed++;
      }
    }
    return { id: r.id, failed };
  });
  if (state?.ok && result) redirect(`/referrals/${result.id}?${result.failed ? `imageErrors=${result.failed}` : "sent=1"}`);
  return state;
}

async function readUpload(fd: FormData): Promise<Upload> {
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) throw errors.validation([{ field: "file", rule: "required", message: "فایلی انتخاب نشده است." }]);
  if (file.size > MAX_IMAGE) throw errors.validation([{ field: "file", rule: "size", message: "حجم فایل حداکثر ۱۵ مگابایت است." }]);
  return { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) };
}

/** kind, caption, takenOn (formToObject skips the file itself). */
const imageMeta = (fd: FormData) => formToObject(fd);

export async function uploadReferralImageAction(referralId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const { state } = await runAction(async (ctx) => addReferralImage(ctx, referralId, await readUpload(fd), imageMeta(fd)));
  if (state?.ok) {
    refresh();
    return { ok: true, message: "تصویر اضافه شد." };
  }
  return state;
}

export async function acceptReferralAction(referralId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const data = formToObject(fd) as Record<string, unknown>;
  // «بیمار جدید است» after the duplicate warning.
  const existing = fd.get("existingPatientId");
  data.confirmNew = existing === "new";
  if (existing === "new") delete data.existingPatientId;
  const { state, result } = await runAction((ctx) => acceptReferral(ctx, referralId, data));
  if (state?.ok && result) redirect(`/episodes/${result.episodeId}#booking`);
  return state;
}

export async function declineReferralAction(referralId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const { state } = await runAction((ctx) => declineReferral(ctx, referralId, formToObject(fd)));
  if (state?.ok) {
    refresh();
    return { ok: true, message: "ارجاع رد شد و دلیل آن برای ارجاع‌دهنده نمایش داده می‌شود." };
  }
  return state;
}

export async function cancelReferralAction(referralId: string): Promise<ActionState> {
  const { state } = await runAction((ctx) => cancelReferral(ctx, referralId));
  if (state?.ok) {
    refresh();
    return { ok: true, message: "ارجاع لغو شد." };
  }
  return state;
}

export async function scheduleReferralFollowupAction(referralId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const days = fd.get("days");
  const { state, result } = await runAction((ctx) => scheduleReferralFollowup(ctx, referralId, { days }));
  if (state?.ok) {
    refresh();
    return {
      ok: true,
      message: result?.followupDays
        ? `پیگیری ارجاع برای ${result.followupDays === 7 ? "۱ هفته" : "۲ هفته"} بعد ثبت شد.`
        : "زمان‌بندی پیگیری لغو شد.",
    };
  }
  return state;
}
