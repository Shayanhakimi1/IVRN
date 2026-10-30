import { timingSafeEqual } from "node:crypto";
import { runSms } from "@/modules/sms/service";
import { env } from "@/shared/config/env";
import { logger } from "@/shared/logging/logger";

/**
 * SMS runner: queues tomorrow's appointment reminders and sends the outbox. Called every few
 * minutes by a systemd timer on the server (127.0.0.1 only; nginx denies /api/internal/) with
 * `Authorization: Bearer $SMS_CRON_SECRET`.
 */
export async function POST(req: Request) {
  const secret = env().SMS_CRON_SECRET;
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret ?? ""}`);
  if (!secret || given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return Response.json({ error: "forbidden" }, { status: 403 });
  }
  try {
    const result = await runSms();
    if (result.reminders || result.sent || result.failed) logger.info(result, "sms run");
    return Response.json(result, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    logger.error({ err: e }, "sms run failed");
    return Response.json({ error: "failed" }, { status: 500 });
  }
}
