import "server-only";
import { createHmac } from "node:crypto";
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lt, lte, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import { auditFromCtx, recordAudit } from "@/modules/audit/service";
import { can, requireOrg, type AuthContext, type OrgContext } from "@/modules/auth/context";
import type { Permission } from "@/modules/auth/permissions";
import { notify } from "@/modules/notifications/service";
import { env } from "@/shared/config/env";
import { clinicalEvaluationEnabled } from "@/shared/config/features";
import { getDb, type Executor } from "@/shared/db/client";
import {
  clinicalGoals,
  clinicalMeasureDefinitions,
  clinicalMeasurements,
  dataExports,
  facilities,
  invoices,
  organizations,
  owners,
  patientOwners,
  patients,
  rehabilitationEpisodes,
  treatmentSessions,
  users,
} from "@/shared/db/schema";
import { EXPORT_FORMATS, EXPORT_KINDS } from "@/shared/db/schema/codes";
import { isoToJalali, isoToJalaliParts } from "@/shared/dates/jalali";
import { utcToZoned, zonedToUtc } from "@/shared/dates/zoned";
import { errors } from "@/shared/errors/app-error";
import { dictionaryCsv, toCsv } from "@/shared/export/csv";
import type { Column, Table } from "@/shared/export/table";
import { toXlsx } from "@/shared/export/xlsx";
import { zip } from "@/shared/export/zip";
import { readBytes, removeBytes, storeBytes } from "@/shared/storage/local";
import { parseInput } from "@/shared/validation/text";
import { ageText, label, labels } from "@/ui/labels";

// Data exports (decision D-11). Operational lists are identifiable and stay inside the center
// (report.export). The research set (export.research) has no names, contacts, staff, free text or
// calendar dates: patients and episodes get stable pseudonymous codes and time is counted in days
// from the episode start. Each export is a file that only its requester can download, through
// the session, for EXPORT_TTL_HOURS; then the bytes are removed.

export const EXPORT_TTL_HOURS = 24;
const MAX_ROWS = 50_000;

export type ExportKind = (typeof EXPORT_KINDS)[number];

const KIND: Record<ExportKind, { permissions: Permission[]; title: string; file: string }> = {
  patients: { permissions: ["report.export", "patient.read"], title: "فهرست بیماران", file: "patients" },
  episodes: { permissions: ["report.export", "episode.read"], title: "دوره‌های درمان", file: "episodes" },
  sessions: { permissions: ["report.export", "episode.read"], title: "جلسه‌ها و خدمات", file: "sessions" },
  invoices: { permissions: ["report.export", "billing.issue"], title: "فاکتورها", file: "invoices" },
  research: { permissions: ["export.research"], title: "داده‌ی پژوهشی بی‌نام", file: "research" },
};

export const exportKinds = (ctx: AuthContext) => EXPORT_KINDS.filter((k) => KIND[k].permissions.every((p) => can(ctx, p))).map((k) => ({ kind: k, title: KIND[k].title }));

export const createExportInput = z
  .object({
    kind: z.enum(EXPORT_KINDS, { error: "نوع خروجی را انتخاب کنید." }),
    format: z.enum(EXPORT_FORMATS).default("xlsx"),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
  })
  .refine((v) => !v.from || !v.to || v.from <= v.to, { path: ["to"], message: "تاریخ پایان باید بعد از تاریخ شروع باشد." });

type Filters = { from?: string; to?: string };

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const col = (key: string, header: string, description: string): Column => ({ key, header, description });
const jalali = (iso: string | null | undefined) => (iso ? isoToJalali(iso) : null);
const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** Facilities the caller may see; null = all. */
const facilityScope = (c: OrgContext) => (c.facilityIds === "all" ? null : c.facilityIds);

async function orgTimeZone(db: Executor, organizationId: string) {
  const [o] = await db.select({ tz: organizations.timezone }).from(organizations).where(eq(organizations.id, organizationId));
  return o?.tz ?? "Asia/Tehran";
}

/** Stable pseudonym per center: the same patient keeps the same code across exports. */
function pseudonym(prefix: string, organizationId: string, id: string) {
  const h = createHmac("sha256", env().FILE_URL_SECRET).update(`research-pseudonym:${organizationId}:${id}`).digest("hex");
  return `${prefix}-${h.slice(0, 10).toUpperCase()}`;
}

const ageMonths = (birth: string | null, estimated: number | null, at: string) => {
  if (birth) return Math.max(0, Math.floor(dayDiff(birth, at) / 30.4375));
  return estimated;
};

// ---------------------------------------------------------------------------
// Datasets
// ---------------------------------------------------------------------------

async function patientsTable(db: Executor, c: OrgContext, f: Filters): Promise<Table> {
  const scope = facilityScope(c);
  const withOwner = can(c, "owner.read");
  const rows = await db
    .select({
      code: patients.localPatientCode,
      name: patients.name,
      species: patients.speciesCode,
      speciesOther: patients.speciesOther,
      breed: patients.breed,
      sex: patients.sexCode,
      neuter: patients.neuterStatus,
      birthDate: patients.birthDate,
      age: patients.estimatedAgeMonths,
      ageText: patients.ageText,
      owner: owners.fullName,
      mobile: owners.mobile,
      phone: owners.phone,
      createdAt: patients.createdAt,
    })
    .from(patients)
    .leftJoin(patientOwners, and(eq(patientOwners.patientId, patients.id), eq(patientOwners.isPrimary, true)))
    .leftJoin(owners, eq(owners.id, patientOwners.ownerId))
    .where(
      and(
        eq(patients.organizationId, c.organizationId),
        isNull(patients.archivedAt),
        f.from ? gte(patients.createdAt, new Date(`${f.from}T00:00:00Z`)) : undefined,
        f.to ? lt(patients.createdAt, new Date(Date.parse(`${f.to}T00:00:00Z`) + 86_400_000)) : undefined,
        scope
          ? sql`exists (select 1 from rehabilitation_episodes e where e.patient_id = ${patients.id} and e.facility_id in (${sql.join(scope.map((x) => sql`${x}`), sql`, `)}))`
          : undefined,
      ),
    )
    .orderBy(asc(patients.localPatientCode))
    .limit(MAX_ROWS);
  const columns = [
    col("code", "کد پرونده", "کد محلی پرونده در مرکز"),
    col("name", "نام حیوان", ""),
    col("species", "گونه", ""),
    col("breed", "نژاد", ""),
    col("sex", "جنسیت", ""),
    col("neuter", "عقیم شده", ""),
    col("birth", "تاریخ تولد", "شمسی؛ اگر دقیق ثبت شده باشد"),
    col("ageText", "سن", "همان‌طور که ثبت شده؛ عدد تنها یعنی سال"),
    col("age", "سن تخمینی (ماه)", "ثبت‌های قدیمی، اگر تاریخ تولد ثبت نشده"),
    ...(withOwner ? [col("owner", "سرپرست", "سرپرست اصلی"), col("mobile", "شماره همراه", ""), col("phone", "تلفن", "")] : []),
    col("created", "تاریخ ثبت", "شمسی"),
  ];
  return {
    name: KIND.patients.title,
    columns,
    rows: rows.map((r) => [
      r.code,
      r.name,
      r.speciesOther ?? label("species", r.species),
      r.breed,
      label("sex", r.sex),
      label("neuter", r.neuter),
      jalali(r.birthDate),
      ageText(r.ageText),
      r.age,
      ...(withOwner ? [r.owner, r.mobile, r.phone] : []),
      isoToJalali(r.createdAt.toISOString().slice(0, 10)),
    ]),
  };
}

const clinician = alias(users, "clinician");

function episodeWhere(c: OrgContext, f: Filters): SQL | undefined {
  const scope = facilityScope(c);
  return and(
    eq(rehabilitationEpisodes.organizationId, c.organizationId),
    f.from ? gte(rehabilitationEpisodes.startDate, f.from) : undefined,
    f.to ? lte(rehabilitationEpisodes.startDate, f.to) : undefined,
    scope ? inArray(rehabilitationEpisodes.facilityId, scope) : undefined,
  );
}

const completedSessions = sql<number>`(select count(*)::int from treatment_sessions s where s.episode_id = ${rehabilitationEpisodes.id} and s.status = 'completed')`;

async function episodesTable(db: Executor, c: OrgContext, f: Filters): Promise<Table> {
  const rows = await db
    .select({
      code: patients.localPatientCode,
      name: patients.name,
      species: patients.speciesCode,
      track: rehabilitationEpisodes.primaryTrack,
      tracks: rehabilitationEpisodes.tracks,
      diagnosis: rehabilitationEpisodes.diagnosisText,
      diagnosisCode: rehabilitationEpisodes.diagnosisCode,
      target: rehabilitationEpisodes.targetBodyCode,
      targets: rehabilitationEpisodes.targetBodyCodes,
      weight: rehabilitationEpisodes.weightKg,
      referral: rehabilitationEpisodes.referralSource,
      surgery: rehabilitationEpisodes.surgeryPerformed,
      surgeryDate: rehabilitationEpisodes.surgeryDate,
      clinician: clinician.fullName,
      facility: facilities.name,
      start: rehabilitationEpisodes.startDate,
      end: rehabilitationEpisodes.endDate,
      status: rehabilitationEpisodes.status,
      discharge: rehabilitationEpisodes.dischargeReason,
      sessions: completedSessions,
    })
    .from(rehabilitationEpisodes)
    .innerJoin(patients, eq(patients.id, rehabilitationEpisodes.patientId))
    .innerJoin(facilities, eq(facilities.id, rehabilitationEpisodes.facilityId))
    .leftJoin(clinician, eq(clinician.id, rehabilitationEpisodes.responsibleClinicianId))
    .where(episodeWhere(c, f))
    .orderBy(asc(rehabilitationEpisodes.startDate))
    .limit(MAX_ROWS);
  return {
    name: KIND.episodes.title,
    columns: [
      col("code", "کد پرونده", ""),
      col("name", "نام حیوان", ""),
      col("species", "گونه", ""),
      col("track", "مسیر بالینی", ""),
      col("diagnosis", "تشخیص", ""),
      col("diagnosisCode", "کد تشخیص", ""),
      col("target", "عضو هدف", ""),
      col("weight", "وزن (کیلوگرم)", ""),
      col("referral", "ارجاع", ""),
      col("surgery", "عمل جراحی انجام شده", ""),
      col("surgeryDate", "تاریخ جراحی", "شمسی"),
      col("clinician", "درمانگر مسئول", ""),
      col("facility", "شعبه", ""),
      col("start", "تاریخ شروع", "شمسی"),
      col("end", "تاریخ پایان", "شمسی"),
      col("status", "وضعیت", ""),
      col("discharge", "دلیل ترخیص", ""),
      col("sessions", "جلسه‌های انجام‌شده", "تعداد جلسه با وضعیت انجام‌شده"),
    ],
    rows: rows.map((r) => [
      r.code,
      r.name,
      label("species", r.species),
      labels("track", r.tracks, r.track),
      r.diagnosis,
      r.diagnosisCode,
      r.target ? labels("targetBody", r.targets, r.target) : null,
      r.weight != null ? Number(r.weight) : null,
      r.referral ? label("referral", r.referral) : null,
      r.surgery,
      jalali(r.surgeryDate),
      r.clinician,
      r.facility,
      jalali(r.start),
      jalali(r.end),
      label("episodeStatus", r.status),
      r.discharge,
      r.sessions,
    ]),
  };
}

const therapist = alias(users, "therapist");

async function sessionsTable(db: Executor, c: OrgContext, f: Filters): Promise<Table> {
  const tz = await orgTimeZone(db, c.organizationId);
  const scope = facilityScope(c);
  const rows = await db
    .select({
      id: treatmentSessions.id,
      start: treatmentSessions.scheduledStart,
      end: treatmentSessions.scheduledEnd,
      code: patients.localPatientCode,
      name: patients.name,
      therapist: therapist.fullName,
      facility: facilities.name,
      status: treatmentSessions.status,
      tolerance: treatmentSessions.toleranceCode,
      services: sql<string>`(select string_agg(d.label_fa, '، ' order by sm.created_at) from session_modalities sm join modality_definitions d on d.id = sm.modality_definition_id where sm.session_id = ${treatmentSessions.id})`,
      fees: sql<number | null>`(select sum(sm.fee_amount)::bigint from session_modalities sm where sm.session_id = ${treatmentSessions.id})`,
      invoiceNumbers: sql<string | null>`(select string_agg(distinct i.number::text, '، ') from invoice_items ii join invoices i on i.id = ii.invoice_id where ii.session_id = ${treatmentSessions.id} and i.status = 'issued')`,
    })
    .from(treatmentSessions)
    .innerJoin(patients, eq(patients.id, treatmentSessions.patientId))
    .innerJoin(facilities, eq(facilities.id, treatmentSessions.facilityId))
    .innerJoin(therapist, eq(therapist.id, treatmentSessions.therapistId))
    .where(
      and(
        eq(treatmentSessions.organizationId, c.organizationId),
        f.from ? gte(treatmentSessions.scheduledStart, zonedToUtc(f.from, "00:00", tz)) : undefined,
        f.to ? lt(treatmentSessions.scheduledStart, zonedToUtc(f.to, "23:59", tz)) : undefined,
        scope ? inArray(treatmentSessions.facilityId, scope) : undefined,
      ),
    )
    .orderBy(asc(treatmentSessions.scheduledStart))
    .limit(MAX_ROWS);
  return {
    name: KIND.sessions.title,
    columns: [
      col("date", "تاریخ", "شمسی، به وقت مرکز"),
      col("from", "از ساعت", ""),
      col("to", "تا ساعت", ""),
      col("code", "کد پرونده", ""),
      col("name", "نام حیوان", ""),
      col("therapist", "درمانگر", ""),
      col("facility", "شعبه", ""),
      col("status", "وضعیت", ""),
      col("tolerance", "تحمل جلسه", ""),
      col("services", "خدمات", ""),
      col("fees", "جمع هزینه (ریال)", "جمع هزینه‌ی خدمات جلسه"),
      col("invoices", "شماره فاکتور", "فاکتورهای صادرشده‌ی این جلسه"),
    ],
    rows: rows.map((r) => {
      const s = utcToZoned(r.start, tz);
      return [
        isoToJalali(s.dateIso),
        s.time,
        utcToZoned(r.end, tz).time,
        r.code,
        r.name,
        r.therapist,
        r.facility,
        label("sessionStatus", r.status),
        r.tolerance ? label("tolerance", r.tolerance) : null,
        r.services,
        r.fees != null ? Number(r.fees) : null,
        r.invoiceNumbers,
      ];
    }),
  };
}

async function invoicesTable(db: Executor, c: OrgContext, f: Filters): Promise<Table> {
  const tz = await orgTimeZone(db, c.organizationId);
  const rows = await db
    .select({
      number: invoices.number,
      issuedAt: invoices.issuedAt,
      code: patients.localPatientCode,
      name: patients.name,
      snapshot: invoices.snapshot,
      total: invoices.totalAmount,
      status: invoices.status,
      voidReason: invoices.voidReason,
      facilityId: rehabilitationEpisodes.facilityId,
    })
    .from(invoices)
    .innerJoin(patients, eq(patients.id, invoices.patientId))
    .innerJoin(rehabilitationEpisodes, eq(rehabilitationEpisodes.id, invoices.episodeId))
    .where(
      and(
        eq(invoices.organizationId, c.organizationId),
        f.from ? gte(invoices.issuedAt, zonedToUtc(f.from, "00:00", tz)) : undefined,
        f.to ? lt(invoices.issuedAt, zonedToUtc(f.to, "23:59", tz)) : undefined,
        facilityScope(c) ? inArray(rehabilitationEpisodes.facilityId, facilityScope(c)!) : undefined,
      ),
    )
    .orderBy(asc(invoices.number))
    .limit(MAX_ROWS);
  return {
    name: KIND.invoices.title,
    columns: [
      col("number", "شماره فاکتور", ""),
      col("issued", "تاریخ صدور", "شمسی"),
      col("serviceDate", "تاریخ جلسه", "روز خدمات فاکتور"),
      col("code", "کد پرونده", ""),
      col("name", "نام حیوان", ""),
      col("owner", "سرپرست", "در زمان صدور"),
      col("lines", "تعداد خدمت", ""),
      col("total", "مبلغ (ریال)", ""),
      col("status", "وضعیت", ""),
      col("voidReason", "دلیل ابطال", ""),
    ],
    rows: rows.map((r) => [
      r.number,
      isoToJalali(utcToZoned(r.issuedAt, tz).dateIso),
      r.snapshot.lines[0] ? isoToJalali(r.snapshot.lines[0].date) : null,
      r.code,
      r.name,
      r.snapshot.owner.fullName,
      r.snapshot.lines.length,
      r.total,
      label("invoiceStatus", r.status),
      r.voidReason,
    ]),
  };
}

/** The anonymized research set: linked tables keyed by pseudonymous patient and episode codes. */
async function researchTables(db: Executor, c: OrgContext, f: Filters): Promise<Table[]> {
  const tz = await orgTimeZone(db, c.organizationId);
  const eps = await db
    .select({
      id: rehabilitationEpisodes.id,
      patientId: rehabilitationEpisodes.patientId,
      species: patients.speciesCode,
      sex: patients.sexCode,
      neuter: patients.neuterStatus,
      breed: patients.breed,
      birthDate: patients.birthDate,
      estimatedAge: patients.estimatedAgeMonths,
      weight: rehabilitationEpisodes.weightKg,
      track: rehabilitationEpisodes.primaryTrack,
      diagnosisCode: rehabilitationEpisodes.diagnosisCode,
      target: rehabilitationEpisodes.targetBodyCode,
      referral: rehabilitationEpisodes.referralSource,
      surgeryDate: rehabilitationEpisodes.surgeryDate,
      hasSurgery: sql<boolean>`${rehabilitationEpisodes.surgeryPerformed} is not null and ${rehabilitationEpisodes.surgeryPerformed} <> ''`,
      start: rehabilitationEpisodes.startDate,
      end: rehabilitationEpisodes.endDate,
      status: rehabilitationEpisodes.status,
      sessions: completedSessions,
    })
    .from(rehabilitationEpisodes)
    .innerJoin(patients, eq(patients.id, rehabilitationEpisodes.patientId))
    .where(episodeWhere(c, f))
    .orderBy(asc(rehabilitationEpisodes.startDate))
    .limit(MAX_ROWS);
  const byId = new Map(eps.map((e) => [e.id, e]));
  const ids = eps.map((e) => e.id);
  const E = (id: string) => pseudonym("E", c.organizationId, id);
  const P = (id: string) => pseudonym("P", c.organizationId, id);

  const [measures, sessions, goals] = ids.length
    ? await Promise.all([
        db
          .select({
            episodeId: clinicalMeasurements.episodeId,
            code: clinicalMeasureDefinitions.measureCode,
            version: clinicalMeasureDefinitions.scaleVersion,
            labelFa: clinicalMeasureDefinitions.labelFa,
            valueNumeric: clinicalMeasurements.valueNumeric,
            valueCode: clinicalMeasurements.valueCode,
            unit: clinicalMeasurements.unitCode,
            side: clinicalMeasurements.sideCode,
            limb: clinicalMeasurements.limbCode,
            measuredAt: clinicalMeasurements.measuredAt,
            fromAssessment: sql<boolean>`${clinicalMeasurements.assessmentId} is not null`,
          })
          .from(clinicalMeasurements)
          .innerJoin(clinicalMeasureDefinitions, eq(clinicalMeasureDefinitions.id, clinicalMeasurements.measureDefinitionId))
          .where(and(eq(clinicalMeasurements.organizationId, c.organizationId), inArray(clinicalMeasurements.episodeId, ids), isNull(clinicalMeasurements.supersededAt)))
          .orderBy(asc(clinicalMeasurements.measuredAt))
          .limit(MAX_ROWS),
        db
          .select({
            episodeId: treatmentSessions.episodeId,
            start: treatmentSessions.scheduledStart,
            status: treatmentSessions.status,
            tolerance: treatmentSessions.toleranceCode,
            minutes: sql<number>`(extract(epoch from (${treatmentSessions.scheduledEnd} - ${treatmentSessions.scheduledStart})) / 60)::int`,
            services: sql<string>`(select string_agg(d.modality_code, ';' order by sm.created_at) from session_modalities sm join modality_definitions d on d.id = sm.modality_definition_id where sm.session_id = treatment_sessions.id)`,
          })
          .from(treatmentSessions)
          .where(and(eq(treatmentSessions.organizationId, c.organizationId), inArray(treatmentSessions.episodeId, ids)))
          .orderBy(asc(treatmentSessions.scheduledStart))
          .limit(MAX_ROWS),
        db
          .select({
            episodeId: clinicalGoals.episodeId,
            code: clinicalMeasureDefinitions.measureCode,
            baseline: clinicalGoals.baselineValue,
            target: clinicalGoals.targetValue,
            unit: clinicalGoals.targetUnit,
            direction: clinicalGoals.direction,
            status: clinicalGoals.status,
            outcome: clinicalGoals.outcomeValue,
            due: clinicalGoals.dueDate,
          })
          .from(clinicalGoals)
          .innerJoin(clinicalMeasureDefinitions, eq(clinicalMeasureDefinitions.id, clinicalGoals.measureDefinitionId))
          .where(and(eq(clinicalGoals.organizationId, c.organizationId), inArray(clinicalGoals.episodeId, ids)))
          .limit(MAX_ROWS),
      ])
    : [[], [], []];

  const day = (episodeId: string, iso: string) => dayDiff(byId.get(episodeId)!.start, iso);
  const local = (d: Date) => utcToZoned(d, tz).dateIso;
  const tables: Table[] = [
    {
      name: "دوره‌ها",
      columns: [
        col("patient", "کد پژوهشی بیمار", "کد ثابت و غیرقابل‌بازگشت بیمار در این مرکز (HMAC)"),
        col("episode", "کد پژوهشی دوره", "کد ثابت دوره؛ کلید پیوند با جدول‌های دیگر"),
        col("species", "گونه", "کد گونه (dog، cat، …)"),
        col("sex", "جنسیت", "کد جنسیت"),
        col("neuter", "عقیم", "کد وضعیت عقیم‌سازی"),
        col("breed", "نژاد", ""),
        col("age", "سن در شروع (ماه)", "از تاریخ تولد، یا سن تخمینی ثبت‌شده"),
        col("weight", "وزن (کیلوگرم)", "وزن در پذیرش"),
        col("track", "مسیر بالینی", "کد مسیر بالینی"),
        col("diagnosisCode", "کد تشخیص", "متن تشخیص خارج شده است (متن آزاد)"),
        col("target", "عضو هدف", "کد عضو هدف"),
        col("referral", "منبع ارجاع", "کد منبع ارجاع"),
        col("surgery", "جراحی", "آیا عمل جراحی ثبت شده است"),
        col("surgeryDay", "روز جراحی", "روز جراحی نسبت به شروع دوره (منفی = پیش از شروع)"),
        col("year", "سال شروع", "سال شمسی شروع دوره؛ تاریخ دقیق خارج شده است"),
        col("length", "طول دوره (روز)", "از شروع تا پایان؛ خالی برای دوره‌ی باز"),
        col("status", "وضعیت", "کد وضعیت دوره"),
        col("sessions", "جلسه‌های انجام‌شده", ""),
      ],
      rows: eps.map((e) => [
        P(e.patientId),
        E(e.id),
        e.species,
        e.sex,
        e.neuter,
        e.breed,
        ageMonths(e.birthDate, e.estimatedAge, e.start),
        e.weight != null ? Number(e.weight) : null,
        e.track,
        e.diagnosisCode,
        e.target,
        e.referral,
        e.hasSurgery,
        e.surgeryDate ? dayDiff(e.start, e.surgeryDate) : null,
        isoToJalaliParts(e.start).jy,
        e.end ? dayDiff(e.start, e.end) : null,
        e.status,
        e.sessions,
      ]),
    },
    {
      name: "اندازه‌گیری‌ها",
      columns: [
        col("episode", "کد پژوهشی دوره", ""),
        col("measure", "کد معیار", "کد پایدار معیار در کاتالوگ"),
        col("version", "نسخه‌ی مقیاس", ""),
        col("label", "عنوان معیار", ""),
        col("value", "مقدار عددی", ""),
        col("code", "مقدار کدی", "برای معیارهای انتخابی"),
        col("unit", "واحد", ""),
        col("side", "سمت", ""),
        col("limb", "اندام", ""),
        col("day", "روز", "روز اندازه‌گیری نسبت به شروع دوره"),
        col("source", "منبع", "assessment = ارزیابی، session = جلسه"),
      ],
      rows: measures.map((m) => [
        E(m.episodeId),
        m.code,
        m.version,
        m.labelFa,
        m.valueNumeric,
        m.valueCode,
        m.unit,
        m.side,
        m.limb,
        day(m.episodeId, local(m.measuredAt)),
        m.fromAssessment ? "assessment" : "session",
      ]),
    },
    {
      name: "جلسه‌ها",
      columns: [
        col("episode", "کد پژوهشی دوره", ""),
        col("day", "روز", "روز جلسه نسبت به شروع دوره"),
        col("status", "وضعیت", "کد وضعیت جلسه"),
        col("tolerance", "تحمل", "کد تحمل جلسه"),
        col("minutes", "مدت نوبت (دقیقه)", ""),
        col("services", "خدمات", "کد خدمات، جداشده با ;"),
      ],
      rows: sessions.map((s) => [E(s.episodeId), day(s.episodeId, local(s.start)), s.status, s.tolerance, s.minutes, s.services]),
    },
    {
      name: "اهداف",
      columns: [
        col("episode", "کد پژوهشی دوره", ""),
        col("measure", "کد معیار", ""),
        col("baseline", "مقدار پایه", ""),
        col("target", "مقدار هدف", ""),
        col("unit", "واحد", ""),
        col("direction", "جهت بهبود", "higher / lower"),
        col("status", "وضعیت", "کد وضعیت هدف"),
        col("outcome", "مقدار نهایی", ""),
        col("due", "روز موعد", "موعد نسبت به شروع دوره"),
      ],
      rows: goals.map((g) => [E(g.episodeId), g.code, g.baseline, g.target, g.unit, g.direction, g.status, g.outcome, g.due ? day(g.episodeId, g.due) : null]),
    },
  ];
  // Measurements and goals belong to clinical evaluation, which is held back (src/shared/config/features.ts).
  return clinicalEvaluationEnabled() ? tables : tables.filter((t) => !EVALUATION_TABLES.has(t.name));
}

const EVALUATION_TABLES = new Set(["اندازه‌گیری‌ها", "اهداف"]);
/** File name of each research table inside the CSV zip. */
const CSV_NAMES: Record<string, string> = { "دوره‌ها": "episodes", "اندازه‌گیری‌ها": "measurements", "جلسه‌ها": "sessions", "اهداف": "goals" };

async function buildTables(db: Executor, c: OrgContext, kind: ExportKind, f: Filters): Promise<Table[]> {
  switch (kind) {
    case "patients":
      return [await patientsTable(db, c, f)];
    case "episodes":
      return [await episodesTable(db, c, f)];
    case "sessions":
      return [await sessionsTable(db, c, f)];
    case "invoices":
      return [await invoicesTable(db, c, f)];
    case "research":
      return researchTables(db, c, f);
  }
}

// ---------------------------------------------------------------------------
// Commands and queries
// ---------------------------------------------------------------------------

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

function requireKind(c: OrgContext, kind: ExportKind) {
  if (!KIND[kind].permissions.every((p) => can(c, p))) throw errors.forbidden("اجازه‌ی این خروجی را ندارید.");
}

/** Removes the files of expired exports (the rows stay as the record). */
async function purgeExpired(db: Executor) {
  const expired = await db
    .select({ id: dataExports.id, key: dataExports.storageKey })
    .from(dataExports)
    .where(and(isNotNull(dataExports.storageKey), lt(dataExports.expiresAt, new Date())))
    .limit(200);
  for (const e of expired) {
    await removeBytes(e.key!);
    await db.update(dataExports).set({ storageKey: null, purgedAt: new Date() }).where(eq(dataExports.id, e.id));
  }
}

export async function createExport(ctx: AuthContext, raw: unknown) {
  const c = requireOrg(ctx);
  const input = parseInput(createExportInput, raw);
  requireKind(c, input.kind);
  const db = getDb();
  await purgeExpired(db);
  const filters: Filters = { from: input.from, to: input.to };
  const tables = await buildTables(db, c, input.kind, filters);
  const rowCount = tables.reduce((n, t) => n + t.rows.length, 0);
  const stamp = new Date().toISOString().slice(0, 10);
  const base = `${KIND[input.kind].file}-${stamp}`;
  let bytes: Uint8Array;
  let fileName: string;
  let mimeType: string;
  if (input.format === "xlsx") {
    bytes = toXlsx(tables);
    fileName = `${base}.xlsx`;
    mimeType = XLSX;
  } else if (tables.length === 1) {
    bytes = toCsv(tables[0]);
    fileName = `${base}.csv`;
    mimeType = "text/csv; charset=utf-8";
  } else {
    // Several linked tables as CSV: one file each plus the data dictionary, in a zip.
    bytes = zip([...tables.map((t, i) => ({ name: `${CSV_NAMES[t.name] ?? `table${i + 1}`}.csv`, data: toCsv(t) })), { name: "dictionary.csv", data: dictionaryCsv(tables) }]);
    fileName = `${base}.zip`;
    mimeType = "application/zip";
  }
  const stored = await storeBytes(bytes);
  try {
    return await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(dataExports)
        .values({
          organizationId: c.organizationId,
          kind: input.kind,
          format: input.format,
          filters: Object.fromEntries(Object.entries(filters).filter(([, v]) => v)) as Record<string, string>,
          requestedBy: c.userId,
          expiresAt: new Date(Date.now() + EXPORT_TTL_HOURS * 3600_000),
          rowCount,
          fileName,
          mimeType,
          sizeBytes: bytes.byteLength,
          sha256: stored.sha256,
          storageKey: stored.key,
        })
        .returning({ id: dataExports.id, expiresAt: dataExports.expiresAt });
      await recordAudit(tx, {
        ...auditFromCtx(c),
        action: input.kind === "research" ? "export.research" : "export.create",
        entityType: "data_export",
        entityId: row.id,
        metadata: { kind: input.kind, format: input.format, rows: rowCount, ...filters },
      });
      await notify(tx, {
        userIds: [c.userId],
        organizationId: c.organizationId,
        kind: "export_ready",
        title: `خروجی «${KIND[input.kind].title}» آماده است`,
        body: `تا ${EXPORT_TTL_HOURS} ساعت قابل دریافت است.`,
        href: "/exports",
      });
      return { id: row.id, rowCount, fileName, expiresAt: row.expiresAt };
    });
  } catch (e) {
    await removeBytes(stored.key);
    throw e;
  }
}

/** The caller's own exports in this center, newest first, with their state. */
export async function listExports(ctx: AuthContext) {
  const c = requireOrg(ctx);
  const db = getDb();
  await purgeExpired(db);
  const rows = await db
    .select({
      id: dataExports.id,
      kind: dataExports.kind,
      format: dataExports.format,
      filters: dataExports.filters,
      createdAt: dataExports.createdAt,
      expiresAt: dataExports.expiresAt,
      rowCount: dataExports.rowCount,
      fileName: dataExports.fileName,
      sizeBytes: dataExports.sizeBytes,
      purgedAt: dataExports.purgedAt,
      downloadCount: dataExports.downloadCount,
    })
    .from(dataExports)
    .where(and(eq(dataExports.organizationId, c.organizationId), eq(dataExports.requestedBy, c.userId)))
    .orderBy(desc(dataExports.createdAt))
    .limit(50);
  return rows.map((r) => ({ ...r, title: KIND[r.kind as ExportKind]?.title ?? r.kind, available: !r.purgedAt && r.expiresAt > new Date() }));
}

/**
 * The file, for its requester only, while it has not expired and they still hold the
 * permission. Every download is counted and audited.
 */
export async function downloadExport(ctx: AuthContext, id: string) {
  const c = requireOrg(ctx);
  const eid = parseInput(z.uuid(), id);
  const db = getDb();
  const [e] = await db
    .select()
    .from(dataExports)
    .where(and(eq(dataExports.id, eid), eq(dataExports.organizationId, c.organizationId), eq(dataExports.requestedBy, c.userId)));
  if (!e) throw errors.notFound();
  requireKind(c, e.kind as ExportKind);
  if (!e.storageKey || e.expiresAt <= new Date()) throw errors.businessRule("EXPORT_EXPIRED", "مهلت دریافت این خروجی تمام شده است؛ دوباره بسازید.");
  const bytes = await readBytes(e.storageKey);
  await db.transaction(async (tx) => {
    await tx.update(dataExports).set({ downloadCount: sql`${dataExports.downloadCount} + 1` }).where(eq(dataExports.id, e.id));
    await recordAudit(tx, { ...auditFromCtx(c), action: "export.download", entityType: "data_export", entityId: e.id, metadata: { kind: e.kind } });
  });
  return { bytes, fileName: e.fileName, mimeType: e.mimeType };
}
