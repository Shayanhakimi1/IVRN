import { listInvoices } from "@/modules/billing/service";
import { api } from "@/shared/http/api";

export const GET = api<{ id: string }>(async ({ ctx, params }) => listInvoices(ctx, params.id));
