import { getBillingSettings, updateBillingSettings } from "@/modules/billing/service";
import { api } from "@/shared/http/api";

export const GET = api(async ({ ctx }) => getBillingSettings(ctx));
/** Price per service (rial) and whether therapists may change fees. */
export const PUT = api(async ({ ctx, body }) => {
  await updateBillingSettings(ctx, await body());
  return getBillingSettings(ctx);
});
