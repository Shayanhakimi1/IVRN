import { voidInvoice } from "@/modules/billing/service";
import { api } from "@/shared/http/api";

export const POST = api<{ id: string }>(async ({ ctx, params, body }) => {
  await voidInvoice(ctx, params.id, await body());
  return null;
});
