import { setModalityHidden, setModalityStatus } from "@/modules/modalities/service";
import { errors } from "@/shared/errors/app-error";
import { api } from "@/shared/http/api";

/** action: retire | activate (center services) · hide | show (shared services, for this center). */
export const POST = api<{ id: string; action: string }>(async ({ ctx, params }) => {
  switch (params.action) {
    case "retire":
    case "activate":
      await setModalityStatus(ctx, params.id, params.action === "retire" ? "retired" : "active");
      return null;
    case "hide":
    case "show":
      await setModalityHidden(ctx, params.id, params.action === "hide");
      return null;
    default:
      throw errors.notFound();
  }
});
