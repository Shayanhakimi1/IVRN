"use server";

import { refresh } from "next/cache";
import {
  adoptGuide,
  createGuide,
  createOwnerLink,
  deleteGuide,
  platformDeleteGuide,
  platformRemoveMedia,
  platformSetShared,
  removeGuideMedia,
  revokeOwnerLink,
  setCenterUploadAccess,
  setGuideShared,
  setGuideStatus,
  updateGuide,
} from "@/modules/exercises/service";
import { errors } from "@/shared/errors/app-error";
import { formToObject, runAction, type ActionState } from "@/shared/http/action";

const done = (message: string): ActionState => {
  refresh();
  return { ok: true, message };
};

export async function createGuideAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { state } = await runAction((ctx) => createGuide(ctx, formToObject(fd)));
  return state?.ok ? done("تمرین به فیلم‌های آموزشی اضافه شد؛ حالا فیلم یا عکسش را بارگذاری کنید.") : state;
}

export async function updateGuideAction(guideId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const { state } = await runAction((ctx) => updateGuide(ctx, guideId, formToObject(fd)));
  return state?.ok ? done("توضیحات تمرین ذخیره شد.") : state;
}

export async function setGuideStatusAction(guideId: string, status: "active" | "archived"): Promise<ActionState> {
  const { state } = await runAction((ctx) => setGuideStatus(ctx, guideId, status));
  return state?.ok ? done(status === "archived" ? "تمرین بایگانی شد." : "تمرین دوباره فعال شد.") : state;
}

/** Videos and photos are uploaded through /api/v1/exercise-guides/{id}/media (streamed to disk). */

export async function deleteGuideAction(guideId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const { state } = await runAction((ctx) => {
    if (fd.get("confirm") !== "on") throw errors.validation([{ field: "confirm", rule: "required" }], "برای حذف، تیک تأیید را بزنید.");
    return deleteGuide(ctx, guideId);
  });
  return state?.ok ? done("تمرین و فیلم‌هایش حذف شد.") : state;
}

export async function setGuideSharedAction(guideId: string, shared: boolean): Promise<ActionState> {
  const { state } = await runAction((ctx) => setGuideShared(ctx, guideId, shared));
  return state?.ok ? done(shared ? "این تمرین حالا برای مراکز دیگر هم نمایش داده می‌شود." : "نمایش این تمرین به مراکز دیگر متوقف شد.") : state;
}

export async function adoptGuideAction(sourceGuideId: string): Promise<ActionState> {
  const { state } = await runAction((ctx) => adoptGuide(ctx, sourceGuideId));
  return state?.ok ? done("تمرین به فیلم‌های آموزشی مرکز شما اضافه شد.") : state;
}

// Platform admin

export async function platformRemoveMediaAction(fileId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const { state } = await runAction((ctx) => platformRemoveMedia(ctx, fileId, formToObject(fd)));
  return state?.ok ? done("فایل از همه‌ی مراکز حذف شد.") : state;
}

export async function platformDeleteGuideAction(guideId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const { state } = await runAction((ctx) => {
    if (fd.get("confirm") !== "on") throw errors.validation([{ field: "confirm", rule: "required" }], "برای حذف، تیک تأیید را بزنید.");
    return platformDeleteGuide(ctx, guideId, formToObject(fd));
  });
  return state?.ok ? done("تمرین و فایل‌هایش حذف شد.") : state;
}

export async function platformSetSharedAction(guideId: string, shared: boolean): Promise<ActionState> {
  const { state } = await runAction((ctx) => platformSetShared(ctx, guideId, shared));
  return state?.ok ? done(shared ? "اشتراک دوباره فعال شد." : "نمایش به مراکز دیگر متوقف شد.") : state;
}

export async function setCenterUploadAccessAction(organizationId: string, allowed: boolean): Promise<ActionState> {
  const { state } = await runAction((ctx) => setCenterUploadAccess(ctx, organizationId, allowed));
  return state?.ok ? done(allowed ? "بارگذاری فیلم برای این مرکز فعال شد." : "بارگذاری فیلم برای این مرکز بسته شد.") : state;
}

export async function removeGuideMediaAction(mediaId: string): Promise<ActionState> {
  const { state } = await runAction((ctx) => removeGuideMedia(ctx, mediaId));
  return state?.ok ? done("فایل حذف شد.") : state;
}

export async function createOwnerLinkAction(episodeId: string): Promise<ActionState> {
  const { state } = await runAction((ctx) => createOwnerLink(ctx, episodeId));
  return state?.ok ? done("لینک برنامه‌ی تمرین ساخته شد؛ آن را برای صاحب حیوان بفرستید.") : state;
}

export async function revokeOwnerLinkAction(episodeId: string): Promise<ActionState> {
  const { state } = await runAction((ctx) => revokeOwnerLink(ctx, episodeId));
  return state?.ok ? done("لینک غیرفعال شد و دیگر باز نمی‌شود.") : state;
}
