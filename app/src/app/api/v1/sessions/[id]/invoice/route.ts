import { getSessionBilling, issueInvoice } from "@/modules/billing/service";
import { api } from "@/shared/http/api";

/** The session day's services, fees, total and invoices. */
export const GET = api<{ id: string }>(async ({ ctx, params }) => getSessionBilling(ctx, params.id));
/** After the session: invoices every service of that day not yet invoiced; returns the owner's link. */
export const POST = api<{ id: string }>(async ({ ctx, params }) => issueInvoice(ctx, params.id), { status: 201 });
