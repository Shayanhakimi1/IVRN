import { listStarterTemplates } from "@/modules/templates/service";
import { api } from "@/shared/http/api";

/** Starter forms from the prototype, with whether this center already imported each. */
export const GET = api(async ({ ctx }) => listStarterTemplates(ctx));
