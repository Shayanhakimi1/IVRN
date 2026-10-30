import { adoptMeasureDefinition, newScaleVersion, publishMeasureDefinition, retireMeasureDefinition } from "@/modules/measures/service";
import { errors } from "@/shared/errors/app-error";
import { api } from "@/shared/http/api";

/** action: adopt (copy a shared seed as a draft) · publish · new-version · retire. */
export const POST = api<{ id: string; action: string }>(async ({ ctx, params }) => {
  switch (params.action) {
    case "adopt":
      return adoptMeasureDefinition(ctx, params.id);
    case "publish":
      await publishMeasureDefinition(ctx, params.id);
      return null;
    case "new-version":
      return newScaleVersion(ctx, params.id);
    case "retire":
      await retireMeasureDefinition(ctx, params.id);
      return null;
    default:
      throw errors.notFound();
  }
});
