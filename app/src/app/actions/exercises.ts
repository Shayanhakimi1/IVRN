"use server";

import { refresh } from "next/cache";
import { addGuideMedia, createGuide, createOwnerLink, removeGuideMedia, revokeOwnerLink, setGuideStatus, updateGuide } from "@/modules/exercises/service";
import { EXERCISE_MEDIA_MAX_MB } from "@/modules/files/service";
import { formToObject, runAction, type ActionState } from "@/shared/http/action";
import { readUpload } from "@/shared/http/upload";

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

export async function addGuideMediaAction(guideId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const { state, result } = await runAction(async (ctx) => addGuideMedia(ctx, guideId, await readUpload(fd, EXERCISE_MEDIA_MAX_MB * 1024 * 1024), formToObject(fd)));
  return state?.ok ? done(result?.kind === "video" ? "فیلم بارگذاری شد." : "عکس بارگذاری شد.") : state;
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
