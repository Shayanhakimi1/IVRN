import { z } from "zod";
import { setActiveOrganization } from "@/modules/auth/service";
import { api } from "@/shared/http/api";
import { parseInput } from "@/shared/validation/text";

export const POST = api(async ({ ctx, body }) => {
  const { organizationId } = parseInput(z.object({ organizationId: z.string() }), await body());
  await setActiveOrganization(ctx, organizationId);
  return null;
});
