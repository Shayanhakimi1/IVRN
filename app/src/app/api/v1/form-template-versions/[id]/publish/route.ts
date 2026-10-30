import { getVersion, publishVersion } from "@/modules/templates/service";
import { api } from "@/shared/http/api";

export const POST = api<{ id: string }>(async ({ ctx, params }) => {
  await publishVersion(ctx, params.id);
  return getVersion(ctx, params.id);
});
