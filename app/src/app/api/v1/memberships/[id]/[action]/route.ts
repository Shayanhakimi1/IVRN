import { decideMembership } from "@/modules/memberships/service";
import { errors } from "@/shared/errors/app-error";
import { api } from "@/shared/http/api";

export const POST = api<{ id: string; action: string }>(async ({ ctx, params, body }) => {
  if (params.action !== "approve" && params.action !== "disable") throw errors.notFound();
  await decideMembership(ctx, params.id, { ...((await body()) as object), action: params.action });
  return null;
});
