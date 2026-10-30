import { listAuditLogs } from "@/modules/audit/service";
import { api } from "@/shared/http/api";

/** Audit events of the active organization (audit.read). */
export const GET = api(async ({ ctx, query }) => listAuditLogs(ctx, query));
