import { z } from "zod";
import { requestMembership } from "@/modules/memberships/service";
import { api } from "@/shared/http/api";
import { parseInput } from "@/shared/validation/text";

export const POST = api(
  async ({ ctx, body }) => {
    const { organizationId } = parseInput(z.object({ organizationId: z.string() }), await body());
    return requestMembership(ctx, organizationId);
  },
  { status: 201 },
);
