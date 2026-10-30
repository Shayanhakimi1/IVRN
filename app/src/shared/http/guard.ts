import "server-only";
import { redirect } from "next/navigation";
import type { AuthContext } from "@/modules/auth/context";
import type { Permission } from "@/modules/auth/permissions";
import { getAuthContext } from "./request";

/** For pages: the signed-in user's context, or a redirect to the login page. */
export async function requireUser(): Promise<AuthContext> {
  const ctx = await getAuthContext();
  if (!ctx) redirect("/login");
  return ctx;
}

/** For pages: requires a permission; users without it are sent back to the dashboard. */
export async function requirePagePermission(permission: Permission): Promise<AuthContext> {
  const ctx = await requireUser();
  if (!ctx.permissions.has(permission)) redirect("/dashboard");
  return ctx;
}
