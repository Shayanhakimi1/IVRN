import { listSessions } from "@/modules/sessions/service";
import { api } from "@/shared/http/api";

/** Calendar: ?date=YYYY-MM-DD&days=1..31&therapistId=&facilityId= (local days of the center). */
export const GET = api(async ({ ctx, query }) => listSessions(ctx, query));
