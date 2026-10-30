import { listEpisodeBilling } from "@/modules/billing/service";
import { api } from "@/shared/http/api";

/** Per session day: services with fees, total, invoices, and whether an invoice can be issued now. */
export const GET = api<{ id: string }>(async ({ ctx, params }) => listEpisodeBilling(ctx, params.id));
