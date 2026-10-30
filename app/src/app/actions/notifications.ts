"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { markRead } from "@/modules/notifications/service";
import { getAuthContext } from "@/shared/http/request";

/** Opening a notification marks it read and follows its link (a same-site path only). */
export async function openNotificationAction(id: string, href: string | null) {
  const ctx = await getAuthContext();
  if (!ctx) redirect("/login");
  await markRead(ctx, { ids: [id] });
  redirect(href && href.startsWith("/") && !href.startsWith("//") ? href : "/notifications");
}

export async function markAllReadAction() {
  const ctx = await getAuthContext();
  if (!ctx) redirect("/login");
  await markRead(ctx);
  refresh();
}
