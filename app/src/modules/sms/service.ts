import "server-only";
import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { after } from "next/server";
import { z } from "zod";
import { auditFromCtx, recordAudit } from "@/modules/audit/service";
import { requireOrg, requirePermission, type AuthContext } from "@/modules/auth/context";
import { getDb, type Executor } from "@/shared/db/client";
import { memberships, organizations, referrals, smsMessages, smsTemplates, users } from "@/shared/db/schema";
import { SMS_KINDS } from "@/shared/db/schema/codes";
import { isoToJalaliParts, toFaDigits } from "@/shared/dates/jalali";
import { addDaysIso, utcToZoned, zonedDayRange } from "@/shared/dates/zoned";
import { errors } from "@/shared/errors/app-error";
import { logger } from "@/shared/logging/logger";
import { formBoolean, mobile, parseInput, toLatinDigits } from "@/shared/validation/text";
import { getCredit, sendPattern, smsProvider } from "./provider";

// SMS (ملی پیامک patterns). Messages are written to the outbox inside the event's transaction and
// sent after it commits (right away for referrals; reminders by the runner the day before).
// Texts never carry clinical details: pet, owner and center names, a date and a time at most.

export type SmsKind = (typeof SMS_KINDS)[number];

/** The pattern texts to register in the provider panel; {n} is the n-th variable. */
export const SMS_TEMPLATES: Record<SmsKind, { title: string; text: string; vars: string[]; recipients: string }> = {
  appointment_reminder: {
    title: "یادآوری نوبت",
    text: "{0} عزیز، یادآوری نوبت فیزیوتراپی {1}: فردا {2} ساعت {3} در {4}. در صورت عدم امکان حضور با {5} تماس بگیرید.\nپت فیزیو",
    vars: ["نام صاحب حیوان", "نام حیوان", "روز و تاریخ", "ساعت", "نام مرکز", "تلفن مرکز"],
    recipients: "صاحب اصلی حیوان، یک روز پیش از نوبت",
  },
  referral_received: {
    title: "ارجاع جدید",
    text: "ارجاع جدید فیزیوتراپی: بیمار {0} (صاحب: {1}) از {2}. برای بررسی و پذیرش به سامانه پت فیزیو مراجعه کنید.\napp.vetrehabiran.org",
    vars: ["نام حیوان", "نام صاحب", "مرکز ارجاع‌دهنده"],
    recipients: "مدیر مرکز مقصد و درمانگر انتخاب‌شده (یا همه‌ی درمانگران مرکز)",
  },
  referral_accepted: {
    title: "پذیرش ارجاع",
    text: "ارجاع بیمار {0} (صاحب: {1}) توسط {2} پذیرفته شد و درمان فیزیوتراپی آغاز می‌شود.\nپت فیزیو",
    vars: ["نام حیوان", "نام صاحب", "مرکز فیزیوتراپی"],
    recipients: "ارجاع‌دهنده و مدیر مرکز ارجاع‌دهنده",
  },
  referral_declined: {
    title: "رد ارجاع",
    text: "ارجاع بیمار {0} توسط {1} پذیرفته نشد. علت را در سامانه پت فیزیو ببینید.\napp.vetrehabiran.org",
    vars: ["نام حیوان", "مرکز فیزیوتراپی"],
    recipients: "ارجاع‌دهنده و مدیر مرکز ارجاع‌دهنده",
  },
  referral_followup: {
    title: "پیگیری ارجاع",
    text: "یادآوری پیگیری ارجاع: بیمار {0} (سرپرست: {1}، تماس: {2}) از {3}. لطفاً برای تایید وقت تماس بگیرید و وضعیت را در پت فیزیو ثبت کنید.\napp.vetrehabiran.org",
    vars: ["نام حیوان", "نام سرپرست", "موبایل سرپرست", "مرکز ارجاع‌دهنده"],
    recipients: "مدیر مرکز و درمانگرِ مشخص‌شده (به‌علاوه درمانگرهای انتخاب‌شده در تنظیمات پیامک مرکز)",
  },
};

/** Reminders go out the day before, between these local hours. */
export const REMINDER_HOURS = { from: 9, to: 21 } as const;
const MAX_ATTEMPTS = 3;

const WEEKDAYS = ["یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه", "شنبه"];
const MONTHS = ["فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور", "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند"];

/** «یکشنبه ۴ آبان» */
export function dayText(iso: string) {
  const { jm, jd } = isoToJalaliParts(iso);
  const wd = new Date(`${iso}T00:00:00Z`).getUTCDay();
  return `${WEEKDAYS[wd]} ${toFaDigits(jd)} ${MONTHS[jm - 1]}`;
}

/** 09xxxxxxxxx, or null when the stored number is not a usable mobile. */
export function normalizeMobile(value: string | null | undefined): string | null {
  if (!value) return null;
  let v = toLatinDigits(value).replace(/[\s()-]/g, "");
  if (v.startsWith("+98")) v = `0${v.slice(3)}`;
  else if (v.startsWith("0098")) v = `0${v.slice(4)}`;
  else if (v.startsWith("98") && v.length === 12) v = `0${v.slice(2)}`;
  else if (v.startsWith("9") && v.length === 10) v = `0${v}`;
  return /^09\d{9}$/.test(v) ? v : null;
}

type Recipient = { mobile: string | null | undefined; userId?: string | null; name?: string | null };

/** Queues one message per distinct mobile; a repeated dedupe key is ignored (idempotent). */
export async function enqueueSms(
  db: Executor,
  m: { organizationId: string | null; kind: SmsKind; recipients: Recipient[]; args: string[]; dedupeKey: string; subject?: string; createdBy?: string | null },
) {
  const seen = new Set<string>();
  const rows = [];
  for (const r of m.recipients) {
    const to = normalizeMobile(r.mobile);
    if (!to || seen.has(to)) continue;
    seen.add(to);
    rows.push({
      organizationId: m.organizationId,
      kind: m.kind,
      recipientMobile: to,
      recipientUserId: r.userId ?? null,
      recipientName: r.name ?? null,
      args: m.args,
      dedupeKey: `${m.dedupeKey}:${to}`,
      subject: m.subject ?? null,
      createdBy: m.createdBy ?? null,
    });
  }
  if (rows.length === 0) return 0;
  const inserted = await db.insert(smsMessages).values(rows).onConflictDoNothing({ target: smsMessages.dedupeKey }).returning({ id: smsMessages.id });
  return inserted.length;
}

/** Sends what was queued once the current request has finished (after the transaction commits). */
export function flushSoon() {
  try {
    after(async () => {
      try {
        await flushQueue();
      } catch (e) {
        logger.error({ err: e }, "sms flush failed");
      }
    });
  } catch {
    // Outside a request (scripts, tests): the runner sends it on its next round.
  }
}

async function orgSetting(db: Executor, organizationId: string, key: "smsReminders" | "smsReferrals") {
  const [o] = await db.select({ settings: organizations.settings }).from(organizations).where(eq(organizations.id, organizationId));
  return o?.settings?.[key] !== false;
}

/** Active members of a center with these roles, with their mobile. */
async function membersByRole(db: Executor, organizationId: string, roles: string[]) {
  return db
    .select({ userId: users.id, mobile: users.mobile, name: users.fullName })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(and(eq(memberships.organizationId, organizationId), eq(memberships.status, "active"), inArray(memberships.roleCode, roles), eq(users.status, "active")));
}

async function userRecipient(db: Executor, userId: string | null) {
  if (!userId) return [];
  return db.select({ userId: users.id, mobile: users.mobile, name: users.fullName }).from(users).where(and(eq(users.id, userId), eq(users.status, "active")));
}

/** A new referral: the target center's admins and the chosen therapist (or all its therapists). */
export async function queueReferralReceived(
  db: Executor,
  r: { id: string; targetOrganizationId: string; targetTherapistId: string | null; petName: string; ownerName: string; sourceName: string; createdBy: string },
) {
  if (!(await orgSetting(db, r.targetOrganizationId, "smsReferrals"))) return 0;
  const admins = await membersByRole(db, r.targetOrganizationId, ["org_admin"]);
  const therapists = r.targetTherapistId ? await userRecipient(db, r.targetTherapistId) : await membersByRole(db, r.targetOrganizationId, ["clinician"]);
  return enqueueSms(db, {
    organizationId: r.targetOrganizationId,
    kind: "referral_received",
    recipients: [...admins, ...therapists].filter((x) => x.userId !== r.createdBy),
    args: [r.petName, r.ownerName, r.sourceName],
    dedupeKey: `referral_received:${r.id}`,
    subject: `referral:${r.id}`,
    createdBy: r.createdBy,
  });
}

/** The decision goes back to the referrer and the referring center's admins. */
export async function queueReferralDecision(
  db: Executor,
  r: { id: string; sourceOrganizationId: string; createdBy: string | null; petName: string; ownerName: string },
  decision: "accepted" | "declined",
  targetName: string,
  actorId: string,
) {
  if (!(await orgSetting(db, r.sourceOrganizationId, "smsReferrals"))) return 0;
  const recipients = [...(await userRecipient(db, r.createdBy)), ...(await membersByRole(db, r.sourceOrganizationId, ["org_admin"]))].filter((x) => x.userId !== actorId);
  return enqueueSms(db, {
    organizationId: r.sourceOrganizationId,
    kind: decision === "accepted" ? "referral_accepted" : "referral_declined",
    recipients,
    args: decision === "accepted" ? [r.petName, r.ownerName, targetName] : [r.petName, targetName],
    dedupeKey: `referral_${decision}:${r.id}`,
    subject: `referral:${r.id}`,
    createdBy: actorId,
  });
}

async function templateMap(db: Executor) {
  const rows = await db.select().from(smsTemplates);
  return new Map(rows.map((t) => [t.kind, t]));
}

/**
 * Tomorrow's booked sessions of every center that sends reminders, queued once per session and
 * start time (a rescheduled session gets a new reminder). Only between 09:00 and 21:00 local time,
 * and only when the reminder pattern is set — otherwise nothing is queued.
 */
export async function queueAppointmentReminders(now = new Date()) {
  const db = getDb();
  const tpl = (await templateMap(db)).get("appointment_reminder");
  if (!tpl?.bodyId || !tpl.enabled || !smsProvider().configured) return 0;
  const orgs = await db
    .select({ id: organizations.id, name: organizations.name, phone: organizations.phone, tz: organizations.timezone })
    .from(organizations)
    .where(
      and(
        eq(organizations.approvalStatus, "approved"),
        eq(organizations.status, "active"),
        sql`coalesce(${organizations.settings}->>'smsReminders', 'true') <> 'false'`,
      ),
    );
  let queued = 0;
  for (const o of orgs) {
    const local = utcToZoned(now, o.tz);
    const hour = Number(local.time.slice(0, 2));
    if (hour < REMINDER_HOURS.from || hour >= REMINDER_HOURS.to) continue;
    const tomorrow = addDaysIso(local.dateIso, 1);
    const { from, to } = zonedDayRange(tomorrow, o.tz);
    const res = await db.execute<{ id: string; scheduled_start: Date | string; pet: string; owner_name: string | null; owner_mobile: string | null }>(sql`
      select s.id, s.scheduled_start, p.name as pet, o.full_name as owner_name, o.mobile as owner_mobile
      from treatment_sessions s
      join patients p on p.id = s.patient_id
      left join lateral (
        select ow.full_name, ow.mobile from patient_owners po
        join owners ow on ow.id = po.owner_id and ow.archived_at is null
        where po.patient_id = s.patient_id
        order by po.is_primary desc, po.created_at
        limit 1
      ) o on true
      where s.organization_id = ${o.id} and s.status = 'scheduled'
        and s.scheduled_start >= ${from.toISOString()} and s.scheduled_start < ${to.toISOString()}`);
    for (const s of res.rows) {
      const start = new Date(s.scheduled_start);
      queued += await enqueueSms(db, {
        organizationId: o.id,
        kind: "appointment_reminder",
        recipients: [{ mobile: s.owner_mobile, name: s.owner_name }],
        args: [s.owner_name ?? "همراه گرامی", s.pet, dayText(tomorrow), toFaDigits(utcToZoned(start, o.tz).time), o.name, o.phone ? toFaDigits(o.phone) : "مرکز"],
        dedupeKey: `reminder:${s.id}:${start.toISOString()}`,
        subject: `session:${s.id}`,
      });
    }
  }
  return queued;
}

/** Sends queued messages: claims a batch (no double sending), retries transient errors. */
export async function flushQueue(limit = 50) {
  const db = getDb();
  const claimed = await db.execute<{ id: string; kind: SmsKind; recipient_mobile: string; args: string[]; attempts: number }>(sql`
    update sms_messages set locked_until = now() + interval '2 minutes', attempts = attempts + 1
    where id in (
      select id from sms_messages
      where status = 'queued' and (locked_until is null or locked_until < now())
      order by created_at limit ${limit} for update skip locked)
    returning id, kind, recipient_mobile, args, attempts`);
  if (claimed.rows.length === 0) return { sent: 0, failed: 0, skipped: 0 };
  const templates = await templateMap(db);
  const provider = smsProvider();
  const stats = { sent: 0, failed: 0, skipped: 0 };
  for (const m of claimed.rows) {
    const tpl = templates.get(m.kind);
    const skip = !provider.configured ? "سرویس پیامک تنظیم نشده است." : !tpl?.bodyId ? "کد الگوی این پیامک ثبت نشده است." : !tpl.enabled ? "این نوع پیامک خاموش است." : null;
    if (skip) {
      await db.update(smsMessages).set({ status: "skipped", error: skip, lockedUntil: null }).where(eq(smsMessages.id, m.id));
      stats.skipped++;
      continue;
    }
    const r = await sendPattern(m.recipient_mobile, tpl!.bodyId!, m.args);
    if (r.ok) {
      await db.update(smsMessages).set({ status: "sent", providerId: r.providerId, error: null, sentAt: new Date(), lockedUntil: null }).where(eq(smsMessages.id, m.id));
      stats.sent++;
    } else if (r.retry && m.attempts < MAX_ATTEMPTS) {
      await db
        .update(smsMessages)
        .set({ error: r.error, lockedUntil: new Date(Date.now() + 5 * 60_000 * m.attempts) })
        .where(eq(smsMessages.id, m.id));
    } else {
      await db.update(smsMessages).set({ status: "failed", error: r.error, lockedUntil: null }).where(eq(smsMessages.id, m.id));
      stats.failed++;
    }
  }
  return stats;
}

/**
 * Follow-up SMS for open referrals (`submitted`) whose scheduled 7- or 14-day follow-up date has
 * arrived (or whose repeat interval has elapsed). Sent during daytime hours (09:00–21:00 local)
 * to the center's admin(s), the target therapist (or setting clinician when unaddressed), and any
 * therapists explicitly selected by the center admin in SMS settings — never all therapists.
 */
export async function queueReferralFollowups(now = new Date()) {
  const db = getDb();
  const tpl = (await templateMap(db)).get("referral_followup");
  if (!tpl?.bodyId || !tpl.enabled || !smsProvider().configured) return 0;
  const orgs = await db
    .select({ id: organizations.id, tz: organizations.timezone, settings: organizations.settings })
    .from(organizations)
    .where(
      and(
        eq(organizations.approvalStatus, "approved"),
        eq(organizations.status, "active"),
        eq(organizations.acceptsReferrals, true),
        sql`coalesce(${organizations.settings}->>'smsReferralFollowup', 'true') <> 'false'`,
      ),
    );
  let queued = 0;
  for (const o of orgs) {
    const local = utcToZoned(now, o.tz);
    const hour = Number(local.time.slice(0, 2));
    if (hour < REMINDER_HOURS.from || hour >= REMINDER_HOURS.to) continue;
    const repeatDays = Math.min(30, Math.max(1, Math.trunc(o.settings?.smsReferralFollowupRepeatDays ?? 1)));
    const maxCount = Math.min(10, Math.max(1, Math.trunc(o.settings?.smsReferralFollowupMaxCount ?? 3)));
    const extraTherapistIds = Array.isArray(o.settings?.smsReferralFollowupTherapistIds) ? o.settings.smsReferralFollowupTherapistIds : [];

    const candidates = await db
      .select({ id: referrals.id })
      .from(referrals)
      .where(
        and(
          eq(referrals.targetOrganizationId, o.id),
          eq(referrals.status, "submitted"),
          isNotNull(referrals.followupDays),
          isNotNull(referrals.followupBaseDate),
          sql`${referrals.followupSentCount} < ${maxCount}`,
        ),
      );
    if (candidates.length === 0) continue;

    for (const cand of candidates) {
      queued += await db.transaction(async (tx) => {
        const [r] = await tx.select().from(referrals).where(eq(referrals.id, cand.id)).for("update");
        if (!r || r.status !== "submitted" || !r.followupDays || !r.followupBaseDate || r.followupSentCount >= maxCount) return 0;
        const dueDate =
          r.followupSentCount === 0 ? addDaysIso(r.followupBaseDate, r.followupDays) : addDaysIso(r.followupLastSentDate ?? r.followupBaseDate, repeatDays);
        if (local.dateIso < dueDate) return 0;

        const admins = await membersByRole(tx, o.id, ["org_admin"]);
        const therapistIdSet = new Set<string>(extraTherapistIds);
        if (r.targetTherapistId) {
          therapistIdSet.add(r.targetTherapistId);
        } else if (r.followupSetBy) {
          const [setter] = await tx
            .select({ userId: memberships.userId })
            .from(memberships)
            .where(and(eq(memberships.organizationId, o.id), eq(memberships.userId, r.followupSetBy), eq(memberships.status, "active"), eq(memberships.roleCode, "clinician")));
          if (setter) therapistIdSet.add(setter.userId);
        }
        const therapistIds = [...therapistIdSet];
        const selectedTherapists = therapistIds.length
          ? await tx
              .select({ userId: users.id, mobile: users.mobile, name: users.fullName })
              .from(memberships)
              .innerJoin(users, eq(users.id, memberships.userId))
              .where(and(eq(memberships.organizationId, o.id), eq(memberships.status, "active"), eq(users.status, "active"), inArray(users.id, therapistIds)))
          : [];

        const [source] = await tx.select({ name: organizations.name }).from(organizations).where(eq(organizations.id, r.sourceOrganizationId));
        const sourceName = r.sourceOrganizationId === o.id ? "بخش جراحی همین مرکز" : (source?.name ?? "مرکز دیگر");
        const rawOwnerMobile = typeof r.payload?.owner?.mobile === "string" ? r.payload.owner.mobile : null;
        const normalizedOwnerMobile = normalizeMobile(rawOwnerMobile);
        const ownerMobileArg = normalizedOwnerMobile ? toFaDigits(normalizedOwnerMobile) : "ثبت نشده";
        const attemptNum = r.followupSentCount + 1;

        const inserted = await enqueueSms(tx, {
          organizationId: o.id,
          kind: "referral_followup",
          recipients: [...admins, ...selectedTherapists],
          args: [r.petName, r.ownerName, ownerMobileArg, sourceName],
          dedupeKey: `referral_followup:${r.id}:${r.followupBaseDate}:${r.followupDays}:${attemptNum}`,
          subject: `referral:${r.id}`,
        });
        await tx
          .update(referrals)
          .set({ followupSentCount: attemptNum, followupLastSentAt: now, followupLastSentDate: local.dateIso })
          .where(eq(referrals.id, r.id));
        return inserted;
      });
    }
  }
  return queued;
}

/** One round of the runner (systemd timer → /api/internal/sms/run). */
export async function runSms(now = new Date()) {
  const reminders = await queueAppointmentReminders(now);
  const followups = await queueReferralFollowups(now);
  const flushed = await flushQueue();
  return { reminders, followups, ...flushed };
}

// ---------------------------------------------------------------------------
// Platform admin: patterns, provider status, test message, log
// ---------------------------------------------------------------------------

export async function getSmsAdmin(ctx: AuthContext) {
  requirePermission(ctx, "platform.sms.manage");
  const db = getDb();
  const [templates, recent, counts, credit] = await Promise.all([
    templateMap(db),
    db
      .select({
        id: smsMessages.id,
        kind: smsMessages.kind,
        mobile: smsMessages.recipientMobile,
        name: smsMessages.recipientName,
        status: smsMessages.status,
        error: smsMessages.error,
        createdAt: smsMessages.createdAt,
        sentAt: smsMessages.sentAt,
        organizationName: organizations.name,
      })
      .from(smsMessages)
      .leftJoin(organizations, eq(organizations.id, smsMessages.organizationId))
      .orderBy(desc(smsMessages.createdAt))
      .limit(50),
    db
      .select({ status: smsMessages.status, n: sql<number>`count(*)::int` })
      .from(smsMessages)
      .where(sql`${smsMessages.createdAt} > now() - interval '30 days'`)
      .groupBy(smsMessages.status),
    smsProvider().configured ? getCredit() : Promise.resolve(null),
  ]);
  return {
    provider: smsProvider(),
    credit,
    templates: SMS_KINDS.map((kind) => ({ kind, ...SMS_TEMPLATES[kind], bodyId: templates.get(kind)?.bodyId ?? null, enabled: templates.get(kind)?.enabled ?? true })),
    recent,
    last30: Object.fromEntries(counts.map((c) => [c.status, c.n])) as Partial<Record<string, number>>,
  };
}

const optionalBodyId = z.preprocess((v) => (v === "" || v == null ? null : toLatinDigits(String(v)).trim()), z.coerce.number().int().positive("کد الگو باید عدد مثبت باشد.").max(2_000_000_000).nullable());

const templateInput = z.object({ bodyId: optionalBodyId.default(null), enabled: formBoolean().default(false) }).default({ bodyId: null, enabled: false });

/** Form: `<kind>.bodyId`, `<kind>.enabled` for every kind (an unchecked box is absent). */
export const smsTemplatesInput = z.object({
  appointment_reminder: templateInput,
  referral_received: templateInput,
  referral_accepted: templateInput,
  referral_declined: templateInput,
  referral_followup: templateInput,
});

export async function saveSmsTemplates(ctx: AuthContext, raw: unknown) {
  requirePermission(ctx, "platform.sms.manage");
  const input = parseInput(smsTemplatesInput, raw);
  await getDb().transaction(async (tx) => {
    for (const kind of SMS_KINDS) {
      const values = { bodyId: input[kind].bodyId, enabled: input[kind].enabled, updatedAt: new Date(), updatedBy: ctx.userId };
      await tx.insert(smsTemplates).values({ kind, ...values }).onConflictDoUpdate({ target: smsTemplates.kind, set: values });
    }
    await recordAudit(tx, { ...auditFromCtx(ctx), organizationId: null, action: "sms.templates.update", entityType: "sms_templates" });
  });
}

/** Sample variables for a test message of each kind. */
const SAMPLE_ARGS: Record<SmsKind, string[]> = {
  appointment_reminder: ["سارا امیری", "رکسی", "یکشنبه ۴ آبان", "۱۰:۳۰", "مرکز نمونه", "۰۲۱۱۲۳۴۵۶۷۸"],
  referral_received: ["رکسی", "سارا امیری", "کلینیک نمونه"],
  referral_accepted: ["رکسی", "سارا امیری", "مرکز نمونه"],
  referral_declined: ["رکسی", "مرکز نمونه"],
  referral_followup: ["رکسی", "سارا امیری", "۰۹۱۲۱۲۳۴۵۶۷", "کلینیک نمونه"],
};

export const testSmsInput = z.object({ kind: z.enum(SMS_KINDS), mobile: mobile() });

export async function sendTestSms(ctx: AuthContext, raw: unknown) {
  requirePermission(ctx, "platform.sms.manage");
  const input = parseInput(testSmsInput, raw);
  const db = getDb();
  const key = `test:${randomUUID()}`;
  await enqueueSms(db, { organizationId: null, kind: input.kind, recipients: [{ mobile: input.mobile, userId: ctx.userId, name: "پیامک آزمایشی" }], args: SAMPLE_ARGS[input.kind], dedupeKey: key, createdBy: ctx.userId });
  await flushQueue();
  const [row] = await db.select({ status: smsMessages.status, error: smsMessages.error }).from(smsMessages).where(eq(smsMessages.dedupeKey, `${key}:${input.mobile}`));
  return row ?? { status: "skipped", error: null };
}

// ---------------------------------------------------------------------------
// Center: on/off switches and the center's own log
// ---------------------------------------------------------------------------

export async function getOrgSms(ctx: AuthContext) {
  const c = requireOrg(ctx, "org.manage");
  const db = getDb();
  const [[o], recent, templates, clinicians] = await Promise.all([
    db.select({ settings: organizations.settings, phone: organizations.phone }).from(organizations).where(eq(organizations.id, c.organizationId)),
    db
      .select({ id: smsMessages.id, kind: smsMessages.kind, mobile: smsMessages.recipientMobile, name: smsMessages.recipientName, status: smsMessages.status, error: smsMessages.error, createdAt: smsMessages.createdAt, args: smsMessages.args })
      .from(smsMessages)
      .where(eq(smsMessages.organizationId, c.organizationId))
      .orderBy(desc(smsMessages.createdAt))
      .limit(50),
    db.select({ kind: smsTemplates.kind }).from(smsTemplates).where(and(isNotNull(smsTemplates.bodyId), eq(smsTemplates.enabled, true))),
    db
      .select({ id: users.id, fullName: users.fullName, mobile: users.mobile })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(and(eq(memberships.organizationId, c.organizationId), eq(memberships.status, "active"), eq(memberships.roleCode, "clinician"), eq(users.status, "active")))
      .orderBy(users.fullName),
  ]);
  const selectedSet = new Set(Array.isArray(o?.settings?.smsReferralFollowupTherapistIds) ? o.settings.smsReferralFollowupTherapistIds : []);
  return {
    reminders: o?.settings?.smsReminders !== false,
    referrals: o?.settings?.smsReferrals !== false,
    referralFollowup: o?.settings?.smsReferralFollowup !== false,
    referralFollowupRepeatDays: o?.settings?.smsReferralFollowupRepeatDays ?? 1,
    referralFollowupMaxCount: o?.settings?.smsReferralFollowupMaxCount ?? 3,
    referralFollowupTherapistIds: [...selectedSet],
    clinicians: clinicians.map((cl) => ({ ...cl, selected: selectedSet.has(cl.id) })),
    phone: o?.phone ?? null,
    active: smsProvider().configured ? templates.map((t) => t.kind as SmsKind) : [],
    recent,
  };
}

const intRange = (min: number, max: number, def: number, label: string) =>
  z.preprocess(
    (v) => (v === "" || v == null ? def : toLatinDigits(String(v)).trim()),
    z.coerce.number().int(`${label} باید عدد صحیح باشد.`).min(min, `${label} باید حداقل ${toFaDigits(min)} باشد.`).max(max, `${label} باید حداکثر ${toFaDigits(max)} باشد.`),
  );

export const orgSmsInput = z.object({
  smsReminders: formBoolean().default(false),
  smsReferrals: formBoolean().default(false),
  smsReferralFollowup: formBoolean().default(false),
  smsReferralFollowupRepeatDays: intRange(1, 30, 1, "فاصله‌ی تکرار").default(1),
  smsReferralFollowupMaxCount: intRange(1, 10, 3, "حداکثر تعداد ارسال").default(3),
  smsReferralFollowupTherapistIds: z.array(z.uuid()).max(200).default([]),
});

export async function saveOrgSms(ctx: AuthContext, raw: unknown) {
  const c = requireOrg(ctx, "org.manage");
  const input = parseInput(orgSmsInput, raw);
  const uniqueIds = [...new Set(input.smsReferralFollowupTherapistIds)];
  await getDb().transaction(async (tx) => {
    if (uniqueIds.length > 0) {
      const valid = await tx
        .select({ userId: memberships.userId })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .where(
          and(
            eq(memberships.organizationId, c.organizationId),
            eq(memberships.status, "active"),
            eq(memberships.roleCode, "clinician"),
            eq(users.status, "active"),
            inArray(memberships.userId, uniqueIds),
          ),
        );
      if (valid.length !== uniqueIds.length) {
        throw errors.validation([{ field: "smsReferralFollowupTherapistIds", rule: "exists", message: "برخی درمانگرهای انتخاب‌شده در این مرکز فعال نیستند." }]);
      }
    }
    const payload = { ...input, smsReferralFollowupTherapistIds: uniqueIds };
    await tx
      .update(organizations)
      .set({ settings: sql`${organizations.settings} || ${JSON.stringify(payload)}::jsonb`, updatedAt: new Date(), updatedBy: c.userId })
      .where(eq(organizations.id, c.organizationId));
    await recordAudit(tx, {
      ...auditFromCtx(c),
      action: "organization.sms.update",
      entityType: "organization",
      entityId: c.organizationId,
      metadata: {
        smsReminders: input.smsReminders,
        smsReferrals: input.smsReferrals,
        smsReferralFollowup: input.smsReferralFollowup,
        smsReferralFollowupRepeatDays: input.smsReferralFollowupRepeatDays,
        smsReferralFollowupMaxCount: input.smsReferralFollowupMaxCount,
        therapistCount: uniqueIds.length,
      },
    });
  });
}

