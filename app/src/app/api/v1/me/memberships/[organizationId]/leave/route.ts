import { leaveOrganization } from "@/modules/memberships/service";
import { api } from "@/shared/http/api";

/** Leave a center (or withdraw a pending request); body: { note } (optional). */
export const POST = api<{ organizationId: string }>(async ({ ctx, params, body }) => {
  await leaveOrganization(ctx, params.organizationId, (await body()) ?? {});
  return null;
});
