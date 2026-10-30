import { buildOpenApiDocument } from "@/shared/http/openapi";
import { env } from "@/shared/config/env";

/** Machine-readable API description, generated from the same schemas that validate requests. */
export function GET() {
  return Response.json(buildOpenApiDocument(env().APP_ORIGIN), { headers: { "cache-control": "no-store" } });
}
