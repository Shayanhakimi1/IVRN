import { listOrganizationsForReview } from "@/modules/organizations/service";
import { api } from "@/shared/http/api";

/** ?approvalStatus=pending|approved|rejected|suspended&q=&page= (20 per page). */
export const GET = api(async ({ ctx, query }) => listOrganizationsForReview(ctx, query.approvalStatus, { q: query.q, page: query.page }));
