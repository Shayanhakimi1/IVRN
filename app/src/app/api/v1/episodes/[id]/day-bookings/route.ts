import { listDayBookings } from "@/modules/sessions/service";
import { api } from "@/shared/http/api";

/** Legacy «وقت‌های ثبت‌شده در این تاریخ»: ?date=YYYY-MM-DD. */
export const GET = api<{ id: string }>(async ({ ctx, params, query }) => listDayBookings(ctx, params.id, query.date));
