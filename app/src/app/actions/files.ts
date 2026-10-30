"use server";

import { refresh } from "next/cache";
import { deleteMyDocument, removeOrganizationLogo, setOrganizationLogo, uploadClinicianDocument } from "@/modules/files/service";
import { runAction, type ActionState } from "@/shared/http/action";
import { readUpload } from "@/shared/http/upload";

const MB = 1024 * 1024;

export async function uploadDocumentAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { state } = await runAction(async (ctx) => uploadClinicianDocument(ctx, await readUpload(fd, 8 * MB), fd.get("documentKind")));
  if (state?.ok) {
    refresh();
    return { ok: true, message: "مدرک بارگذاری شد." };
  }
  return state;
}

export async function deleteDocumentAction(fileId: string): Promise<ActionState> {
  const { state } = await runAction((ctx) => deleteMyDocument(ctx, fileId));
  if (state?.ok) refresh();
  return state;
}

export async function uploadLogoAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { state } = await runAction(async (ctx) => setOrganizationLogo(ctx, await readUpload(fd, 2 * MB)));
  if (state?.ok) {
    refresh();
    return { ok: true, message: "لوگو ذخیره شد." };
  }
  return state;
}

export async function removeLogoAction(): Promise<ActionState> {
  const { state } = await runAction((ctx) => removeOrganizationLogo(ctx));
  if (state?.ok) refresh();
  return state;
}
