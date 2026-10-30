import { and, desc, eq, inArray, lt, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import { auditFromCtx, recordAudit } from "@/modules/audit/service";
import { cancelFutureSessions } from "@/modules/sessions/service";
import { canAccessFacility, requireOrg, type AuthContext, type OrgContext } from "@/modules/auth/context";
import { getDb, type Executor } from "@/shared/db/client";
import {
  facilities,
  memberships,
  owners,
  patientOwners,
  patients,
  rehabilitationEpisodes,
  users,
} from "@/shared/db/schema";
import { CLINICAL_TRACKS, EPISODE_STATUSES, LIMB_CODES, REFERRAL_SOURCES, TARGET_BODY_CODES } from "@/shared/db/schema/codes";
import { errors } from "@/shared/errors/app-error";
import { isoDate, optionalEnum, optionalIsoDate, optionalLongText, parseInput, toLatinDigits } from "@/shared/validation/text";

/** Limbs implied by the legacy «عضو هدف» choice. */
export function limbsForTarget(code: string | null | undefined): (typeof LIMB_CODES)[number][] {
  switch (code) {
    case "forelimbs_both":
      return ["LF", "RF"];
    case "hindlimbs_both":
      return ["LH", "RH"];
    case "RF":
    case "LF":
    case "RH":
    case "LH":
      return [code];
    default:
      return [];
  }
}

// ---------------------------------------------------------------------------
// Validation (requirements §5.1, §6.1; legacy Admission «اطلاعات جراحی», docs/p1/01-legacy-logic.md §1.2)
// ---------------------------------------------------------------------------

const requiredLongText = (max: number) =>
  optionalLongText(max).pipe(z.string({ error: "این فیلد الزامی است." }).min(1, "این فیلد الزامی است."));

const episodeFields = z.object({
  facilityId: z.uuid().optional(),
  primaryTrack: z.enum(CLINICAL_TRACKS),
  diagnosisText: requiredLongText(2000),
  diagnosisCode: z.string().trim().max(50).nullish(),
  referralSource: optionalEnum(REFERRAL_SOURCES),
  /** Legacy «عضو هدف»; affected limbs are derived from it when not given explicitly. */
  targetBodyCode: optionalEnum(TARGET_BODY_CODES),
  affectedLimbs: z.array(z.enum(LIMB_CODES)).max(4).default([]),
  /** Legacy «وزن» (kg) at admission. */
  weightKg: z
    .preprocess((v) => (v === "" || v === null ? null : typeof v === "string" ? toLatinDigits(v) : v), z.coerce.number().positive("وزن باید بیشتر از صفر باشد.").lt(1000).nullish())
    .transform((v) => (v == null ? v : v.toFixed(2))),
  surgeryPerformed: optionalLongText(3000),
  prescription: optionalLongText(5000),
  startDate: isoDate(),
  onsetDate: optionalIsoDate(),
  surgeryDate: optionalIsoDate(),
  surgeryDescription: optionalLongText(5000),
  historyText: optionalLongText(5000),
  findingsText: optionalLongText(5000),
  /** §6.1: a choice from the common list plus free text («سایر»), each kept as one entry. */
  comorbidities: z.array(z.string().trim().min(1).max(200)).max(30).default([]),
  medications: optionalLongText(3000),
  medicationsReviewedOn: optionalIsoDate(),
  precautions: optionalLongText(3000),
  notes: optionalLongText(5000),
  responsibleClinicianId: z.uuid().optional(),
});

/**
 * What a referrer fills in: the Admission form's clinical part (legacy «اطلاعات جراحی»). The
 * track, start date and responsible clinician are chosen by the physiotherapy center on accept.
 */
export const referralClinicalFields = episodeFields.pick({
  referralSource: true,
  diagnosisText: true,
  targetBodyCode: true,
  weightKg: true,
  surgeryPerformed: true,
  surgeryDate: true,
  onsetDate: true,
  historyText: true,
  findingsText: true,
  surgeryDescription: true,
  notes: true,
  prescription: true,
  medications: true,
  precautions: true,
});

export const createEpisodeInput = episodeFields.superRefine((e, ctx) => {
  const today = new Date().toISOString().slice(0, 10);
  for (const f of ["onsetDate", "surgeryDate", "medicationsReviewedOn"] as const) {
    if (e[f] && e[f]! > today) ctx.addIssue({ code: "custom", path: [f], message: "تاریخ نمی‌تواند در آینده باشد." });
  }
});

export const updateEpisodeInput = episodeFields
  .omit({ facilityId: true })
  .partial()
  .extend({
    status: z.enum(EPISODE_STATUSES).optional(),
    endDate: optionalIsoDate(),
    dischargeReason: optionalLongText(2000),
    /** Required whenever the status changes (recorded in the audit trail). */
    statusReason: optionalLongText(1000),
  });

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function resolveFacility(tx: Executor, c: OrgContext, facilityId?: string): Promise<string> {
  const rows = await tx
    .select({ id: facilities.id })
    .from(facilities)
    .where(and(eq(facilities.organizationId, c.organizationId), eq(facilities.status, "active")));
  const accessible = rows.map((r) => r.id).filter((id) => canAccessFacility(c, id));
  if (facilityId) {
    if (!accessible.includes(facilityId)) throw errors.notFound();
    return facilityId;
  }
  if (accessible.length === 1) return accessible[0];
  throw errors.validation([{ field: "facilityId", rule: "required" }], "شعبه را انتخاب کنید.");
}

/** The responsible clinician must be an active clinician of the same organization. */
async function assertClinician(tx: Executor, c: OrgContext, userId: string) {
  const [m] = await tx
    .select({ id: memberships.id })
    .from(memberships)
    .where(
      and(
        eq(memberships.organizationId, c.organizationId),
        eq(memberships.userId, userId),
        eq(memberships.status, "active"),
        eq(memberships.roleCode, "clinician"),
      ),
    );
  if (!m) throw errors.validation([{ field: "responsibleClinicianId", rule: "active_clinician" }], "درمانگر مسئول معتبر نیست.");
}

/**
 * «جلسه ۸ از ۱۲»: sessions done and the episode's booked plan. A cancelled or missed (no-show)
 * appointment is not part of the plan; no planned count is invented beyond what was booked.
 */
const sessionCountColumns = {
  sessionsDone: sql<number>`(select count(*)::int from treatment_sessions ts where ts.organization_id = ${rehabilitationEpisodes.organizationId} and ts.episode_id = ${rehabilitationEpisodes.id} and ts.status = 'completed')`,
  sessionsPlanned: sql<number>`(select count(*)::int from treatment_sessions ts where ts.organization_id = ${rehabilitationEpisodes.organizationId} and ts.episode_id = ${rehabilitationEpisodes.id} and ts.status in ('scheduled', 'completed'))`,
};

/** Restricts to the member's facilities (decision D-09); no rows when none are assigned. */
function facilityFilter(c: OrgContext) {
  if (c.facilityIds === "all") return undefined;
  return c.facilityIds.length ? inArray(rehabilitationEpisodes.facilityId, c.facilityIds) : sql`false`;
}

// ---------------------------------------------------------------------------
// Commands & queries
// ---------------------------------------------------------------------------

export async function createEpisode(ctx: AuthContext, patientId: string, raw: unknown) {
  const c = requireOrg(ctx, "episode.manage");
  const pid = parseInput(z.uuid(), patientId);
  const input = parseInput(createEpisodeInput, raw);

  return getDb().transaction(async (tx) => {
    const [patient] = await tx
      .select({ id: patients.id })
      .from(patients)
      .where(and(eq(patients.id, pid), eq(patients.organizationId, c.organizationId), sql`${patients.archivedAt} is null`));
    if (!patient) throw errors.notFound();

    const facilityId = await resolveFacility(tx, c, input.facilityId);
    const clinicianId = input.responsibleClinicianId ?? (c.roleCode === "clinician" ? c.userId : undefined);
    if (!clinicianId) {
      throw errors.validation([{ field: "responsibleClinicianId", rule: "required" }], "درمانگر مسئول را انتخاب کنید.");
    }
    await assertClinician(tx, c, clinicianId);

    const [row] = await tx
      .insert(rehabilitationEpisodes)
      .values({
        primaryTrack: input.primaryTrack,
        diagnosisText: input.diagnosisText,
        diagnosisCode: input.diagnosisCode,
        referralSource: input.referralSource,
        targetBodyCode: input.targetBodyCode,
        affectedLimbs: input.affectedLimbs.length ? input.affectedLimbs : limbsForTarget(input.targetBodyCode),
        weightKg: input.weightKg,
        surgeryPerformed: input.surgeryPerformed,
        prescription: input.prescription,
        startDate: input.startDate,
        onsetDate: input.onsetDate,
        surgeryDate: input.surgeryDate,
        surgeryDescription: input.surgeryDescription,
        historyText: input.historyText,
        findingsText: input.findingsText,
        comorbidities: input.comorbidities,
        medications: input.medications,
        medicationsReviewedOn: input.medicationsReviewedOn,
        precautions: input.precautions,
        notes: input.notes,
        organizationId: c.organizationId,
        patientId: pid,
        facilityId,
        responsibleClinicianId: clinicianId,
        status: "active",
        createdBy: c.userId,
        updatedBy: c.userId,
      })
      .returning({ id: rehabilitationEpisodes.id });
    await recordAudit(tx, {
      ...auditFromCtx(c),
      action: "episode.create",
      entityType: "episode",
      entityId: row.id,
      metadata: { patientId: pid, primaryTrack: input.primaryTrack },
    });
    return row;
  });
}

export const listEpisodesInput = z.object({
  status: z.enum(EPISODE_STATUSES).optional(),
  track: z.enum(CLINICAL_TRACKS).optional(),
  patientId: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z.uuid().optional(),
});

/** Active cases of the organization (legacy CaseList) or the episodes of one patient. */
export async function listEpisodes(ctx: AuthContext, raw: unknown) {
  const c = requireOrg(ctx, "episode.read");
  const input = parseInput(listEpisodesInput, raw ?? {});
  const clinician = alias(users, "clinician");
  const rows = await getDb()
    .select({
      id: rehabilitationEpisodes.id,
      status: rehabilitationEpisodes.status,
      primaryTrack: rehabilitationEpisodes.primaryTrack,
      diagnosisText: rehabilitationEpisodes.diagnosisText,
      startDate: rehabilitationEpisodes.startDate,
      endDate: rehabilitationEpisodes.endDate,
      patientId: patients.id,
      patientName: patients.name,
      patientCode: patients.localPatientCode,
      speciesCode: patients.speciesCode,
      ownerName: owners.fullName,
      ownerMobile: owners.mobile,
      clinicianName: clinician.fullName,
      facilityName: facilities.name,
      ...sessionCountColumns,
      /** Local date of the latest finalized assessment («آخرین ارزیابی»). */
      lastAssessed: sql<string | null>`(select to_char(max(a.assessed_at at time zone o.timezone), 'YYYY-MM-DD') from assessments a join organizations o on o.id = a.organization_id where a.organization_id = ${rehabilitationEpisodes.organizationId} and a.episode_id = ${rehabilitationEpisodes.id} and a.status = 'finalized')`,
    })
    .from(rehabilitationEpisodes)
    .innerJoin(patients, eq(patients.id, rehabilitationEpisodes.patientId))
    .innerJoin(facilities, eq(facilities.id, rehabilitationEpisodes.facilityId))
    .leftJoin(patientOwners, and(eq(patientOwners.patientId, patients.id), eq(patientOwners.isPrimary, true)))
    .leftJoin(owners, eq(owners.id, patientOwners.ownerId))
    .leftJoin(clinician, eq(clinician.id, rehabilitationEpisodes.responsibleClinicianId))
    .where(
      and(
        eq(rehabilitationEpisodes.organizationId, c.organizationId),
        facilityFilter(c),
        input.status ? eq(rehabilitationEpisodes.status, input.status) : undefined,
        input.track ? eq(rehabilitationEpisodes.primaryTrack, input.track) : undefined,
        input.patientId ? eq(rehabilitationEpisodes.patientId, input.patientId) : undefined,
        input.cursor ? lt(rehabilitationEpisodes.id, input.cursor) : undefined,
      ),
    )
    .orderBy(desc(rehabilitationEpisodes.id))
    .limit(input.limit + 1);
  const hasMore = rows.length > input.limit;
  const items = hasMore ? rows.slice(0, input.limit) : rows;
  return { items, nextCursor: hasMore ? items[items.length - 1].id : null };
}

export async function getEpisode(ctx: AuthContext, episodeId: string) {
  const c = requireOrg(ctx, "episode.read");
  const id = parseInput(z.uuid(), episodeId);
  const db = getDb();
  const clinician = alias(users, "clinician");
  const [row] = await db
    .select({
      episode: rehabilitationEpisodes,
      patient: {
        id: patients.id,
        name: patients.name,
        localPatientCode: patients.localPatientCode,
        speciesCode: patients.speciesCode,
        speciesOther: patients.speciesOther,
        breed: patients.breed,
        sexCode: patients.sexCode,
        neuterStatus: patients.neuterStatus,
      },
      facilityName: facilities.name,
      clinicianName: clinician.fullName,
      ownerName: owners.fullName,
      ...sessionCountColumns,
      /** Fees of the services of completed sessions (paid at the center after each session). */
      sessionsIncome: sql<number>`(select coalesce(sum(sm.fee_amount), 0)::float8 from session_modalities sm join treatment_sessions ts on ts.id = sm.session_id where ts.organization_id = ${rehabilitationEpisodes.organizationId} and ts.episode_id = ${rehabilitationEpisodes.id} and ts.status = 'completed')`,
    })
    .from(rehabilitationEpisodes)
    .innerJoin(patients, eq(patients.id, rehabilitationEpisodes.patientId))
    .innerJoin(facilities, eq(facilities.id, rehabilitationEpisodes.facilityId))
    .leftJoin(clinician, eq(clinician.id, rehabilitationEpisodes.responsibleClinicianId))
    .leftJoin(patientOwners, and(eq(patientOwners.patientId, patients.id), eq(patientOwners.isPrimary, true)))
    .leftJoin(owners, eq(owners.id, patientOwners.ownerId))
    .where(and(eq(rehabilitationEpisodes.id, id), eq(rehabilitationEpisodes.organizationId, c.organizationId), facilityFilter(c)));
  if (!row) throw errors.notFound();
  await recordAudit(db, { ...auditFromCtx(c), action: "episode.view", entityType: "episode", entityId: id });
  return row;
}

export async function updateEpisode(ctx: AuthContext, episodeId: string, raw: unknown) {
  const c = requireOrg(ctx, "episode.manage");
  const id = parseInput(z.uuid(), episodeId);
  const input = parseInput(updateEpisodeInput, raw);

  await getDb().transaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(rehabilitationEpisodes)
      .where(and(eq(rehabilitationEpisodes.id, id), eq(rehabilitationEpisodes.organizationId, c.organizationId), facilityFilter(c)))
      .for("update");
    if (!current) throw errors.notFound();
    if (current.status === "discharged") {
      throw errors.businessRule("EPISODE_DISCHARGED", "دوره ترخیص‌شده قابل ویرایش نیست؛ برای مراجعه جدید دوره تازه بسازید.");
    }

    const statusChanged = input.status !== undefined && input.status !== current.status;
    if (statusChanged && !input.statusReason && input.status !== "discharged") {
      throw errors.validation([{ field: "statusReason", rule: "required" }], "دلیل تغییر وضعیت را بنویسید.");
    }
    if (input.status === "discharged" && (!input.endDate || !input.dischargeReason)) {
      throw errors.validation(
        [
          ...(input.endDate ? [] : [{ field: "endDate", rule: "required" }]),
          ...(input.dischargeReason ? [] : [{ field: "dischargeReason", rule: "required" }]),
        ],
        "برای ترخیص، تاریخ پایان و دلیل ترخیص لازم است.",
      );
    }
    if (input.responsibleClinicianId) await assertClinician(tx, c, input.responsibleClinicianId);

    const { statusReason, ...fields } = input;
    // Changing «عضو هدف» without explicit limbs keeps the derived limbs in step.
    if (fields.targetBodyCode !== undefined && !(raw as { affectedLimbs?: unknown })?.affectedLimbs) {
      fields.affectedLimbs = limbsForTarget(fields.targetBodyCode);
    }
    const endDate = fields.endDate ?? current.endDate;
    if (endDate && endDate < (fields.startDate ?? current.startDate)) {
      throw errors.validation([{ field: "endDate", rule: "after_start" }], "تاریخ پایان نباید قبل از تاریخ شروع باشد.");
    }

    await tx
      .update(rehabilitationEpisodes)
      .set({ ...fields, updatedAt: new Date(), updatedBy: c.userId })
      .where(eq(rehabilitationEpisodes.id, id));
    // A discharged episode keeps no future appointments.
    const cancelledSessions = input.status === "discharged" ? await cancelFutureSessions(tx, c, id, "ترخیص دوره درمان") : 0;
    await recordAudit(tx, {
      ...auditFromCtx(c),
      action: statusChanged ? `episode.status.${input.status}` : "episode.update",
      entityType: "episode",
      entityId: id,
      reason: statusReason ?? input.dischargeReason ?? undefined,
      metadata: { fields: Object.keys(fields).join(","), previousStatus: current.status, cancelledSessions },
    });
  });
}

/** Active clinicians of the organization, for the «درمانگر مسئول» picker. */
export async function listClinicians(ctx: AuthContext) {
  const c = requireOrg(ctx, "episode.read");
  return getDb()
    .select({ id: users.id, fullName: users.fullName })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(
      and(eq(memberships.organizationId, c.organizationId), eq(memberships.status, "active"), eq(memberships.roleCode, "clinician")),
    )
    .orderBy(users.fullName);
}
