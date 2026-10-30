import "server-only";
import type { NextRequest } from "next/server";
import type { AuthContext } from "@/modules/auth/context";
import { env } from "@/shared/config/env";
import { AppError, errors, isAppError } from "@/shared/errors/app-error";
import { logger } from "@/shared/logging/logger";
import { getAuthContext, getRequestMeta, type RequestMeta } from "./request";

type RouteParams = Record<string, string>;

type HandlerArgs<P extends RouteParams, A extends boolean> = {
  req: NextRequest;
  params: P;
  meta: RequestMeta;
  ctx: A extends true ? AuthContext : AuthContext | null;
  /** Parsed JSON body (empty object when there is none). */
  body: () => Promise<unknown>;
  query: Record<string, string>;
};

type Options<A extends boolean> = { auth?: A; status?: number };

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** Paginated service results become `data: items` with the cursor in `meta`. */
function envelope(result: unknown, requestId: string) {
  if (result && typeof result === "object" && "items" in result && "nextCursor" in result) {
    const r = result as { items: unknown; nextCursor: string | null };
    return { data: r.items, meta: { requestId, nextCursor: r.nextCursor } };
  }
  return { data: result ?? null, meta: { requestId } };
}

function errorResponse(e: AppError, requestId: string) {
  return Response.json(
    { error: { code: e.code, message: e.message, details: e.details }, meta: { requestId } },
    { status: e.status, headers: { "x-request-id": requestId, "cache-control": "no-store" } },
  );
}

/**
 * Wraps a Route Handler: request id, CSRF origin check, authentication, the error
 * envelope of the API contract (docs/p1/04-api-contract.md §4.1) and safe logging.
 */
export function api<P extends RouteParams = RouteParams, A extends boolean = true>(
  handler: (args: HandlerArgs<P, A>) => Promise<unknown>,
  options: Options<A> = {},
) {
  const requireAuth = options.auth !== false;
  return async (req: NextRequest, route: { params: Promise<P> }) => {
    const meta = await getRequestMeta();
    try {
      // Cookie-authenticated mutations must come from our own origin (CSRF, §11.2).
      const origin = req.headers.get("origin");
      if (MUTATING.has(req.method) && origin && origin !== new URL(env().APP_ORIGIN).origin) {
        throw errors.forbidden("درخواست از مبدأ نامعتبر است.");
      }
      const ctx = await getAuthContext();
      if (requireAuth && !ctx) throw errors.unauthenticated();

      const result = await handler({
        req,
        params: (await route.params) ?? ({} as P),
        meta,
        ctx: ctx as HandlerArgs<P, A>["ctx"],
        query: Object.fromEntries(req.nextUrl.searchParams.entries()),
        body: async () => {
          const text = await req.text();
          if (!text) return {};
          try {
            return JSON.parse(text);
          } catch {
            throw errors.validation([{ rule: "json" }], "بدنه درخواست JSON معتبر نیست.");
          }
        },
      });
      // File downloads build their own response (headers, bytes).
      if (result instanceof Response) return result;
      return Response.json(envelope(result, meta.requestId), {
        status: options.status ?? 200,
        headers: { "x-request-id": meta.requestId, "cache-control": "no-store" },
      });
    } catch (e) {
      if (isAppError(e)) return errorResponse(e, meta.requestId);
      logger.error({ err: e, requestId: meta.requestId, path: req.nextUrl.pathname }, "unhandled API error");
      return errorResponse(new AppError("INTERNAL"), meta.requestId);
    }
  };
}
