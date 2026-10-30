import { decideMembership } from "@/modules/memberships/service";
import { api } from "@/shared/http/api";

/** Changes the role and/or facility scope of a membership. */
export const PATCH = api<{ id: string }>(async ({ ctx, params, body }) => {
  await decideMembership(ctx, params.id, { ...((await body()) as object), action: "update" });
  return null;
});
