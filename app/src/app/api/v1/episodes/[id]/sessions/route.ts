import { listEpisodeSessions, scheduleSession } from "@/modules/sessions/service";
import { api } from "@/shared/http/api";

export const GET = api<{ id: string }>(async ({ ctx, params }) => listEpisodeSessions(ctx, params.id));

/** 409 SCHEDULE_OVERLAP lists the conflicts; resend with `overrideReason` (needs session.override_overlap). 409 SAME_DAY_SESSION: resend with `confirmSameDay: true`. */
export const POST = api<{ id: string }>(async ({ ctx, params, body }) => scheduleSession(ctx, params.id, await body()), { status: 201 });
