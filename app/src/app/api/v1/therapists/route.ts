import { listTherapists } from "@/modules/sessions/service";
import { api } from "@/shared/http/api";

/** Active clinicians and assistants who can run sessions. */
export const GET = api(async ({ ctx }) => listTherapists(ctx));
