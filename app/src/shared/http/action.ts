import "server-only";
import type { AuthContext } from "@/modules/auth/context";
import { AppError, isAppError } from "@/shared/errors/app-error";
import { logger } from "@/shared/logging/logger";
import { getAuthContext, getRequestMeta, type RequestMeta } from "./request";

/** Result shown by forms that use `useActionState`. */
export type ActionState = {
  ok: boolean;
  message?: string;
  fieldErrors?: Record<string, string>;
  /** Extra structured data, e.g. duplicate-patient candidates. */
  extra?: Record<string, unknown>;
} | null;

function toState(e: AppError): ActionState {
  const fieldErrors: Record<string, string> = {};
  if (Array.isArray(e.details)) {
    for (const d of e.details) {
      if (d.field && !fieldErrors[d.field]) fieldErrors[d.field] = String(d.message ?? e.message);
    }
  }
  const extra = !Array.isArray(e.details) && e.details ? (e.details as Record<string, unknown>) : undefined;
  // Conflicts such as "username taken" name the field they belong to.
  if (extra && typeof extra.field === "string") fieldErrors[extra.field] = e.message;
  return { ok: false, message: e.message, fieldErrors, extra };
}

/**
 * Runs a Server Action body with the same authentication and error mapping as the API.
 * Server Actions are public endpoints, so the session is verified on every call.
 */
export async function runAction<T>(
  fn: (ctx: AuthContext, meta: RequestMeta) => Promise<T>,
): Promise<{ state: ActionState; result?: T }>;
export async function runAction<T>(
  fn: (ctx: AuthContext | null, meta: RequestMeta) => Promise<T>,
  options: { auth: false },
): Promise<{ state: ActionState; result?: T }>;
export async function runAction<T>(
  fn: (ctx: AuthContext, meta: RequestMeta) => Promise<T>,
  options: { auth?: boolean } = {},
): Promise<{ state: ActionState; result?: T }> {
  const meta = await getRequestMeta();
  try {
    const ctx = await getAuthContext();
    if (options.auth !== false && !ctx) return { state: toState(new AppError("UNAUTHENTICATED")) };
    const result = await fn(ctx as AuthContext, meta);
    return { state: { ok: true }, result };
  } catch (e) {
    if (isAppError(e)) return { state: toState(e) };
    logger.error({ err: e, requestId: meta.requestId }, "unhandled server action error");
    return { state: toState(new AppError("INTERNAL")) };
  }
}

/**
 * FormData → nested object; supports `a.b`, `list.0.x` and repeated `name[]` keys.
 * Empty values are dropped (create forms), or kept as "" with `keepEmpty` (edit forms,
 * where clearing a field must clear the stored value).
 */
export function formToObject(fd: FormData, options: { keepEmpty?: boolean } = {}): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [rawKey, value] of fd.entries()) {
    if (rawKey.startsWith("$ACTION") || typeof value !== "string") continue;
    const isArray = rawKey.endsWith("[]");
    const key = isArray ? rawKey.slice(0, -2) : rawKey;
    const parts = key.split(".");
    let cur = out as Record<string, unknown>;
    parts.forEach((part, i) => {
      const last = i === parts.length - 1;
      if (last) {
        if (isArray) ((cur[part] ??= []) as unknown[]).push(value);
        else if (options.keepEmpty || value.trim() !== "") cur[part] = value;
      } else {
        cur[part] ??= /^\d+$/.test(parts[i + 1]) ? [] : {};
        cur = cur[part] as Record<string, unknown>;
      }
    });
  }
  return out;
}
