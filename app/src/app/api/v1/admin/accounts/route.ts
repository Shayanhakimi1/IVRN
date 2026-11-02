import { listAccounts } from "@/modules/accounts/service";
import { api } from "@/shared/http/api";

/** ?view=pending|clinicians|mobile|centers|referring|users&q=&page= (20 per page). */
export const GET = api(async ({ ctx, query }) => listAccounts(ctx, { view: query.view, q: query.q, page: query.page }));
