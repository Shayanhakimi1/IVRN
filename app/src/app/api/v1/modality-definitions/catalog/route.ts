import { listCatalog } from "@/modules/modalities/service";
import { api } from "@/shared/http/api";

/** The full catalog for the center: shared (with hidden flag), own, retired versions, usage, price. */
export const GET = api(async ({ ctx }) => listCatalog(ctx));
