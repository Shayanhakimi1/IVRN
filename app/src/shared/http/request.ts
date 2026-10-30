import "server-only";
import { randomUUID } from "node:crypto";
import { cookies, headers } from "next/headers";
import { connection } from "next/server";
import { cache } from "react";
import type { AuthContext } from "@/modules/auth/context";
import { buildAuthContext, resolveSession, SESSION_COOKIE } from "@/modules/auth/service";
import { env } from "@/shared/config/env";

export type RequestMeta = { requestId: string; ip: string | null; userAgent: string | null };

/** Request id, client IP and user agent of the current request. */
export const getRequestMeta = cache(async (): Promise<RequestMeta> => {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  return {
    requestId: h.get("x-request-id") ?? randomUUID(),
    ip: forwarded || h.get("x-real-ip") || null,
    userAgent: h.get("user-agent"),
  };
});

/**
 * The authorization context of the current request, or null when not signed in.
 * Memoized per render pass; Server Actions and Route Handlers re-resolve on every call
 * (each call is its own request), so authorization is always checked close to the data.
 */
export const getAuthContext = cache(async (): Promise<AuthContext | null> => {
  // Session checks (idle timeout, revocation, last-seen) belong to the real request, never to
  // a runtime prefetch: they read the clock and write to the database.
  await connection();
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const session = await resolveSession(token);
  if (!session) return null;
  const meta = await getRequestMeta();
  return buildAuthContext(session, { requestId: meta.requestId, ip: meta.ip });
});

export async function setSessionCookie(token: string, expiresAt: Date) {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: env().SESSION_COOKIE_SECURE ? env().SESSION_COOKIE_SECURE === "true" : env().NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export async function clearSessionCookie() {
  (await cookies()).delete(SESSION_COOKIE);
}

export async function getSessionToken(): Promise<string | undefined> {
  return (await cookies()).get(SESSION_COOKIE)?.value;
}
