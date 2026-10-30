import { listClinicians } from "@/modules/episodes/service";
import { api } from "@/shared/http/api";

export const GET = api(async ({ ctx }) => listClinicians(ctx));
