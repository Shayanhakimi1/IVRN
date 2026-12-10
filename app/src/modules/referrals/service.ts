import { and, asc, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import { auditFromCtx, recordAudit } from "@/modules/audit/service";
import { can, canAccessFacility, requireOrg, type AuthContext, type OrgContext } from "@/modules/auth/context";
import { createEpisode, createEpisodeInput, referralClinicalFields } from "@/modules/episodes/service";
import { clinicalImageUrl, storeClinicalImage, type Upload } from "@/modules/files/service";
import { createPatient, ownerFields, patientFields } from "@/modules/patients/service";
import { membersWith, notify } from "@/modules/notifications/service";
import { notOwnCenter } from "@/modules/organizations/service";
import { flushSoon, queueReferralDecision, queueReferralReceived } from "@/modules/sms/service";
import { getDb, type Executor } from "@/shared/db/client";
import {
  clinicalImages,
  facilities,
  files,
  memberships,
  organizations,
  patients,
  referrals,
  rehabilitationEpisodes,
  users,
  type ReferralPayload,
} from "@/shared/db/schema";
import { CLINICAL_TRACKS, IMAGING_KINDS, REFERRAL_FOLLOWUP_DAYS, REFERRAL_STATUSES, TRACK_CHOICES } from "@/shared/db/schema/codes";
import { addDaysIso, utcToZoned } from "@/shared/dates/zoned";
import { errors } from "@/shared/errors/app-error";
import { optionalFaText, optionalIsoDate, optionalLongText, parseInput } from "@/shared/validation/text";

// Referrals for physiotherapy (decision D-23). The source organization (a surgery department of
// the same hospital, or another clinic) sends the Admission form's data plus diagnostic imaging
// to a physiotherapy center. Patient and episode are created in the target center only when one
// of its physiotherapists accepts; until then the referral is the only shared record.

export const createReferralInput = z.object({
  targetOrganizationId: z.uuid({ error: "مرکز فیزیوتراپی را انتخاب کنید." }),
  targetTherapistId: z.uuid().nullish(),
  patient: patientFields,
  owner: ownerFields,
  clinical: referralClinicalFields,
  referrerNote: optionalLongText(2000),
});

export const imageMetaInput = z.object({
  kind: z.enum(IMAGING_KINDS),
  caption: optionalFaText(300),
  takenOn: optionalIsoDate(),
});

export const acceptReferralInput = z.object({
  /** «مسیر بالینی»: one or more tracks; an older client may send a single primary track. */
  tracks: z.array(z.enum(TRACK_CHOICES)).max(TRACK_CHOICES.length).optional(),
  primaryTrack: z.enum(CLINICAL_TRACKS).optional(),
  startDate: z.iso.date().optional(),
  facilityId: z.uuid().optional(),
  responsibleClinicianId: z.uuid().optional(),
  /** Accept into an existing patient record (after the duplicate check). */
  existingPatientId: z.uuid().optional(),
  /** The user reviewed the suspected duplicates and still wants a new record. */
  confirmNew: z.boolean().default(false),
});

export const declineReferralInput = z.object({
  reason: z.string().trim().min(3, "دلیل رد ارجاع را بنویسید.").max(1000),
});

export const scheduleReferralFollowupInput = z.object({
  days: z.preprocess(
    (v) => (v === "" || v == null || v === "clear" ? null : Number(v)),
    z.union([z.literal(REFERRAL_FOLLOWUP_DAYS[0]), z.literal(REFERRAL_FOLLOWUP_DAYS[1]), z.null()], {
      error: "بازه پیگیری باید ۱ هفته (۷ روز) یا ۲ هفته (۱۴ روز) باشد.",
    }),
  ),
});

const listInput = z.object({
  box: z.enum(["inbox", "sent"]).default("inbox"),
  status: z.enum(REFERRAL_STATUSES).optional(),
});

// ---------------------------------------------------------------------------
// Access
// ---------------------------------------------------------------------------

type ReferralRow = typeof referrals.$inferSelect;

/** Which side the caller is on, or null when the referral is not theirs to see. */
function sideOf(c: OrgContext, r: ReferralRow): "target" | "source" | null {
  if (r.targetOrganizationId === c.organizationId && can(c, "referral.receive")) return "target";
  if (r.sourceOrganizationId === c.organizationId && can(c, "referral.create")) {
    // A referrer sees only the referrals they created; center staff see all the center sent.
    if (c.roleCode === "referrer" && r.createdBy !== c.userId) return null;
    return "source";
  }
  return null;
}

async function load(db: Executor, c: OrgContext, id: string, forUpdate = false) {
  const rid = parseInput(z.uuid(), id);
  const q = db
    .select()
    .from(referrals)
    .where(and(eq(referrals.id, rid), or(eq(referrals.targetOrganizationId, c.organizationId), eq(referrals.sourceOrganizationId, c.organizationId))));
  const [r] = forUpdate ? await q.for("update") : await q;
  const side = r ? sideOf(c, r) : null;
  if (!r || !side) throw errors.notFound(); // never disclose another center's referrals
  return { r, side };
}

// ---------------------------------------------------------------------------
// Who sends and who receives (D-23, revised 1 Aban 1405)
// ---------------------------------------------------------------------------

/**
 * Referrals flow one way: from those who refer to the physiotherapy center. Senders are referrer
 * accounts (e.g. a hospital's surgeons) and the staff of referring-only clinics. A physiotherapy
 * center and its physiotherapists receive referrals; they never send one.
 */
export async function getReferralAccess(ctx: AuthContext): Promise<{ canSend: boolean; canReceive: boolean }> {
  if (!ctx.organizationId) return { canSend: false, canReceive: false };
  const [org] = await getDb().select({ accepts: organizations.acceptsReferrals }).from(organizations).where(eq(organizations.id, ctx.organizationId));
  const physio = org?.accepts !== false;
  return {
    canSend: can(ctx, "referral.create") && (ctx.roleCode === "referrer" || !physio),
    canReceive: can(ctx, "referral.receive") && physio && ctx.roleCode !== "referrer",
  };
}

async function requireSender(ctx: AuthContext) {
  const c = requireOrg(ctx, "referral.create");
  if (!(await getReferralAccess(c)).canSend) throw errors.forbidden("ارجاع فقط از طرف ارجاع‌دهنده (بخش جراحی یا کلینیک ارجاع‌دهنده) فرستاده می‌شود.");
  return c;
}

// ---------------------------------------------------------------------------
// Targets
// ---------------------------------------------------------------------------

/** Physiotherapy centers that accept referrals, with their active physiotherapists. */
export async function listReferralTargets(ctx: AuthContext) {
  await requireSender(ctx);
  const db = getDb();
  const orgs = await db
    .select({ id: organizations.id, name: organizations.name, city: organizations.city })
    .from(organizations)
    .where(and(eq(organizations.approvalStatus, "approved"), eq(organizations.status, "active"), eq(organizations.acceptsReferrals, true), notOwnCenter))
    .orderBy(asc(organizations.name));
  if (orgs.length === 0) return [];
  const therapists = await db
    .select({ organizationId: memberships.organizationId, id: users.id, fullName: users.fullName })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(and(inArray(memberships.organizationId, orgs.map((o) => o.id)), eq(memberships.status, "active"), eq(memberships.roleCode, "clinician")))
    .orderBy(asc(users.fullName));
  return orgs.map((o) => ({ ...o, therapists: therapists.filter((t) => t.organizationId === o.id).map(({ id, fullName }) => ({ id, fullName })) }));
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

export async function createReferral(ctx: AuthContext, raw: unknown) {
  const c = await requireSender(ctx);
  const input = parseInput(createReferralInput, raw);
  const db = getDb();
  const [target] = await db
    .select({ id: organizations.id })
    .from(organizations)
    .where(
      and(
        eq(organizations.id, input.targetOrganizationId),
        eq(organizations.approvalStatus, "approved"),
        eq(organizations.status, "active"),
        eq(organizations.acceptsReferrals, true),
        notOwnCenter,
      ),
    );
  if (!target) throw errors.validation([{ field: "targetOrganizationId", rule: "exists", message: "این مرکز ارجاع نمی‌پذیرد." }]);
  if (input.targetTherapistId) {
    const [t] = await db
      .select({ id: memberships.id })
      .from(memberships)
      .where(
        and(
          eq(memberships.organizationId, target.id),
          eq(memberships.userId, input.targetTherapistId),
          eq(memberships.status, "active"),
          eq(memberships.roleCode, "clinician"),
        ),
      );
    if (!t) throw errors.validation([{ field: "targetTherapistId", rule: "exists", message: "این درمانگر در مرکز انتخاب‌شده فعال نیست." }]);
  }
  const payload: ReferralPayload = { patient: input.patient, owner: input.owner, clinical: input.clinical };
  const created = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(referrals)
      .values({
        sourceOrganizationId: c.organizationId,
        targetOrganizationId: target.id,
        targetTherapistId: input.targetTherapistId ?? null,
        petName: input.patient.name,
        ownerName: input.owner.fullName,
        payload,
        referrerNote: input.referrerNote,
        createdBy: c.userId,
        updatedBy: c.userId,
      })
      .returning({ id: referrals.id });
    // One audit row per side, so each center sees the event in its own trail.
    await recordAudit(tx, { ...auditFromCtx(c), action: "referral.create", entityType: "referral", entityId: row.id });
    if (target.id !== c.organizationId) {
      await recordAudit(tx, { ...auditFromCtx(c), organizationId: target.id, action: "referral.receive", entityType: "referral", entityId: row.id });
    }
    // The chosen physiotherapist, or every physiotherapist of the center.
    const [source] = await tx.select({ name: organizations.name }).from(organizations).where(eq(organizations.id, c.organizationId));
    await notify(tx, {
      userIds: input.targetTherapistId ? [input.targetTherapistId] : await membersWith(tx, target.id, "episode.manage"),
      organizationId: target.id,
      kind: "referral_received",
      title: `ارجاع تازه برای فیزیوتراپی: ${input.patient.name}`,
      body: target.id === c.organizationId ? "از بخش جراحی همین مرکز" : `از ${source?.name ?? "مرکز دیگر"}`,
      href: `/referrals/${row.id}`,
      exceptUserId: c.userId,
    });
    await queueReferralReceived(tx, {
      id: row.id,
      targetOrganizationId: target.id,
      targetTherapistId: input.targetTherapistId ?? null,
      petName: input.patient.name,
      ownerName: input.owner.fullName,
      sourceName: target.id === c.organizationId ? "بخش جراحی همین مرکز" : (source?.name ?? "مرکز دیگر"),
      createdBy: c.userId,
    });
    return row;
  });
  flushSoon();
  return created;
}

/** Imaging comes only from the referring side; the physiotherapy center only views it. */
export async function addReferralImage(ctx: AuthContext, referralId: string, upload: Upload, raw: unknown) {
  const c = await requireSender(ctx);
  const meta = parseInput(imageMetaInput, raw);
  const { r, side } = await load(getDb(), c, referralId);
  if (side !== "source" && r.createdBy !== c.userId) throw errors.forbidden("تصاویر تشخیصی را فقط ارجاع‌دهنده بارگذاری می‌کند.");
  if (r.status !== "submitted") throw errors.businessRule("REFERRAL_CLOSED", "ارجاع بررسی شده است؛ تصاویر تازه را در دوره‌ی درمان بارگذاری کنید.");
  return storeClinicalImage(c, r.targetOrganizationId, upload, async (tx, fileId) => {
    await tx.insert(clinicalImages).values({ organizationId: r.targetOrganizationId, fileId, referralId: r.id, ...meta, uploadedBy: c.userId });
  });
}

export async function cancelReferral(ctx: AuthContext, referralId: string) {
  const c = await requireSender(ctx);
  await getDb().transaction(async (tx) => {
    const { r, side } = await load(tx, c, referralId, true);
    if (side !== "source") throw errors.forbidden();
    if (r.status !== "submitted") throw errors.businessRule("REFERRAL_DECIDED", "این ارجاع قبلاً بررسی شده است.");
    await tx.update(referrals).set({ status: "cancelled", decidedAt: new Date(), decidedBy: c.userId, updatedAt: new Date(), updatedBy: c.userId }).where(eq(referrals.id, r.id));
    await recordAudit(tx, { ...auditFromCtx(c), action: "referral.cancel", entityType: "referral", entityId: r.id });
    await notify(tx, {
      userIds: r.targetTherapistId ? [r.targetTherapistId] : await membersWith(tx, r.targetOrganizationId, "episode.manage"),
      organizationId: r.targetOrganizationId,
      kind: "referral_cancelled",
      title: `ارجاع ${r.petName} لغو شد`,
      href: `/referrals/${r.id}`,
      exceptUserId: c.userId,
    });
  });
}

export async function declineReferral(ctx: AuthContext, referralId: string, raw: unknown) {
  const c = requireOrg(ctx, "referral.receive");
  // Like accepting, declining is a clinical decision: the physiotherapist or the center admin.
  if (!can(c, "episode.manage")) throw errors.forbidden("تصمیم درباره‌ی ارجاع با درمانگر فیزیوتراپیست است.");
  const input = parseInput(declineReferralInput, raw);
  await getDb().transaction(async (tx) => {
    const { r, side } = await load(tx, c, referralId, true);
    if (side !== "target") throw errors.forbidden();
    if (r.status !== "submitted") throw errors.businessRule("REFERRAL_DECIDED", "این ارجاع قبلاً بررسی شده است.");
    await tx
      .update(referrals)
      .set({ status: "declined", decisionReason: input.reason, decidedAt: new Date(), decidedBy: c.userId, updatedAt: new Date(), updatedBy: c.userId })
      .where(eq(referrals.id, r.id));
    await recordAudit(tx, { ...auditFromCtx(c), action: "referral.decline", entityType: "referral", entityId: r.id, reason: input.reason });
    await notify(tx, {
      userIds: [r.createdBy],
      organizationId: r.sourceOrganizationId,
      kind: "referral_declined",
      title: `ارجاع ${r.petName} رد شد`,
      body: input.reason,
      href: `/referrals/${r.id}`,
      exceptUserId: c.userId,
    });
    await queueReferralDecision(tx, r, "declined", await centerName(tx, c.organizationId), c.userId);
  });
  flushSoon();
}

/**
 * Accept: the referral's data becomes a patient (or joins an existing one after the duplicate
 * check) and a new episode in this center; its images move to the episode. The referral row is
 * locked for the whole operation, so two physiotherapists cannot accept it twice.
 */
export async function acceptReferral(ctx: AuthContext, referralId: string, raw: unknown) {
  const c = requireOrg(ctx, "referral.receive");
  if (!can(c, "episode.manage") || !can(c, "patient.write")) throw errors.forbidden("پذیرش ارجاع با درمانگر فیزیوتراپیست است.");
  const input = parseInput(acceptReferralInput, raw);
  const db = getDb();
  const accepted = await db.transaction(async (tx) => {
    const { r, side } = await load(tx, c, referralId, true);
    if (side !== "target") throw errors.forbidden();
    if (r.status !== "submitted") throw errors.businessRule("REFERRAL_DECIDED", "این ارجاع قبلاً بررسی شده است.");
    const episodeRaw = {
      ...r.payload.clinical,
      referralSource: r.payload.clinical.referralSource ?? (r.sourceOrganizationId === r.targetOrganizationId ? "surgery_ward" : "other"),
      tracks: input.tracks,
      primaryTrack: input.primaryTrack,
      startDate: input.startDate ?? new Date().toISOString().slice(0, 10),
      facilityId: input.facilityId,
      responsibleClinicianId: input.responsibleClinicianId ?? r.targetTherapistId ?? undefined,
    };
    parseInput(createEpisodeInput, episodeRaw); // fail before creating anything

    let patientId = input.existingPatientId;
    if (patientId) {
      const [p] = await tx.select({ id: patients.id }).from(patients).where(and(eq(patients.id, patientId), eq(patients.organizationId, c.organizationId)));
      if (!p) throw errors.validation([{ field: "existingPatientId", rule: "exists", message: "پرونده‌ی انتخاب‌شده پیدا نشد." }]);
    } else {
      patientId = (await createPatient(c, { patient: r.payload.patient, owners: [{ owner: r.payload.owner, isPrimary: true }], confirmNew: input.confirmNew })).id;
    }
    const episode = await createEpisode(c, patientId, episodeRaw);
    await tx
      .update(referrals)
      .set({ status: "accepted", acceptedPatientId: patientId, acceptedEpisodeId: episode.id, decidedAt: new Date(), decidedBy: c.userId, updatedAt: new Date(), updatedBy: c.userId })
      .where(eq(referrals.id, r.id));
    await tx
      .update(clinicalImages)
      .set({ patientId, episodeId: episode.id })
      .where(and(eq(clinicalImages.referralId, r.id), isNull(clinicalImages.deletedAt)));
    await recordAudit(tx, { ...auditFromCtx(c), action: "referral.accept", entityType: "referral", entityId: r.id, metadata: { episodeId: episode.id } });
    // The referrer learns only that the patient was admitted, never the treatment (D-23).
    await notify(tx, {
      userIds: [r.createdBy],
      organizationId: r.sourceOrganizationId,
      kind: "referral_accepted",
      title: `ارجاع ${r.petName} پذیرفته شد`,
      body: "بیمار در مرکز فیزیوتراپی پذیرش شد.",
      href: `/referrals/${r.id}`,
      exceptUserId: c.userId,
    });
    await queueReferralDecision(tx, r, "accepted", await centerName(tx, c.organizationId), c.userId);
    return { patientId, episodeId: episode.id };
  });
  flushSoon();
  return accepted;
}

/**
 * Target center schedules (or changes/clears) a 7- or 14-day follow-up SMS reminder on an open
 * referral so they remember to call the owner and confirm the appointment before accepting.
 */
export async function scheduleReferralFollowup(ctx: AuthContext, referralId: string, raw: unknown) {
  const c = requireOrg(ctx, "referral.receive");
  const input = parseInput(scheduleReferralFollowupInput, raw);
  return getDb().transaction(async (tx) => {
    const { r, side } = await load(tx, c, referralId, true);
    if (side !== "target") throw errors.forbidden();
    if (r.status !== "submitted") throw errors.businessRule("REFERRAL_DECIDED", "این ارجاع قبلاً بررسی شده است.");
    const [org] = await tx.select({ timezone: organizations.timezone }).from(organizations).where(eq(organizations.id, c.organizationId));
    const todayLocal = utcToZoned(new Date(), org?.timezone ?? "Asia/Tehran").dateIso;
    const now = new Date();
    const setting = input.days !== null;
    await tx
      .update(referrals)
      .set({
        followupDays: input.days,
        followupBaseDate: setting ? todayLocal : null,
        followupSetAt: setting ? now : null,
        followupSetBy: setting ? c.userId : null,
        followupSentCount: 0,
        followupLastSentAt: null,
        followupLastSentDate: null,
        updatedAt: now,
        updatedBy: c.userId,
      })
      .where(eq(referrals.id, r.id));
    await recordAudit(tx, {
      ...auditFromCtx(c),
      action: setting ? "referral.followup.schedule" : "referral.followup.clear",
      entityType: "referral",
      entityId: r.id,
      metadata: { days: input.days, baseDate: setting ? todayLocal : null },
    });
    return {
      followupDays: input.days,
      followupBaseDate: setting ? todayLocal : null,
      followupDueDate: input.days ? addDaysIso(todayLocal, input.days) : null,
    };
  });
}

async function centerName(db: Executor, organizationId: string) {
  const [o] = await db.select({ name: organizations.name }).from(organizations).where(eq(organizations.id, organizationId));
  return o?.name ?? "مرکز فیزیوتراپی";
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

const sourceOrg = alias(organizations, "source_org");
const targetOrg = alias(organizations, "target_org");
const creator = alias(users, "creator");
const therapist = alias(users, "therapist");
const followupSetter = alias(users, "followup_setter");

const listColumns = {
  id: referrals.id,
  status: referrals.status,
  petName: referrals.petName,
  ownerName: referrals.ownerName,
  submittedAt: referrals.submittedAt,
  decidedAt: referrals.decidedAt,
  followupDays: referrals.followupDays,
  followupBaseDate: referrals.followupBaseDate,
  followupSentCount: referrals.followupSentCount,
  createdBy: referrals.createdBy,
  sourceOrganizationId: referrals.sourceOrganizationId,
  targetOrganizationId: referrals.targetOrganizationId,
  sourceName: sourceOrg.name,
  targetName: targetOrg.name,
  creatorName: creator.fullName,
  therapistName: therapist.fullName,
  diagnosis: sql<string>`${referrals.payload}->'clinical'->>'diagnosisText'`,
  species: sql<string>`${referrals.payload}->'patient'->>'speciesCode'`,
  imageCount: sql<number>`(select count(*)::int from clinical_images ci where ci.referral_id = ${referrals.id} and ci.deleted_at is null)`,
};

export async function listReferrals(ctx: AuthContext, raw?: unknown) {
  const c = requireOrg(ctx);
  const input = parseInput(listInput, raw ?? {});
  const access = await getReferralAccess(c);
  if (input.box === "inbox" && !access.canReceive) throw errors.forbidden();
  if (input.box === "sent" && !access.canSend) throw errors.forbidden();
  return getDb()
    .select(listColumns)
    .from(referrals)
    .innerJoin(sourceOrg, eq(sourceOrg.id, referrals.sourceOrganizationId))
    .innerJoin(targetOrg, eq(targetOrg.id, referrals.targetOrganizationId))
    .innerJoin(creator, eq(creator.id, referrals.createdBy))
    .leftJoin(therapist, eq(therapist.id, referrals.targetTherapistId))
    .where(
      and(
        input.box === "inbox"
          ? eq(referrals.targetOrganizationId, c.organizationId)
          : and(eq(referrals.sourceOrganizationId, c.organizationId), c.roleCode === "referrer" ? eq(referrals.createdBy, c.userId) : undefined),
        input.status ? eq(referrals.status, input.status) : undefined,
      ),
    )
    .orderBy(desc(referrals.submittedAt))
    .limit(200);
}

/** Open referrals waiting in this center's inbox (sidebar badge). */
export async function countOpenReferrals(ctx: AuthContext): Promise<number | null> {
  if (!ctx.organizationId || !(await getReferralAccess(ctx)).canReceive) return null;
  const [row] = await getDb()
    .select({ n: sql<number>`count(*)::int` })
    .from(referrals)
    .where(and(eq(referrals.targetOrganizationId, ctx.organizationId), eq(referrals.status, "submitted")));
  return row.n;
}

export async function getReferral(ctx: AuthContext, referralId: string) {
  const c = requireOrg(ctx);
  const db = getDb();
  const { r, side } = await load(db, c, referralId);
  const [names] = await db
    .select({
      sourceName: sourceOrg.name,
      targetName: targetOrg.name,
      creatorName: creator.fullName,
      creatorMobile: creator.mobile,
      therapistName: therapist.fullName,
      followupSetterName: followupSetter.fullName,
    })
    .from(referrals)
    .innerJoin(sourceOrg, eq(sourceOrg.id, referrals.sourceOrganizationId))
    .innerJoin(targetOrg, eq(targetOrg.id, referrals.targetOrganizationId))
    .innerJoin(creator, eq(creator.id, referrals.createdBy))
    .leftJoin(therapist, eq(therapist.id, referrals.targetTherapistId))
    .leftJoin(followupSetter, eq(followupSetter.id, referrals.followupSetBy))
    .where(eq(referrals.id, r.id));
  const images = await db
    .select({ id: clinicalImages.id, fileId: clinicalImages.fileId, kind: clinicalImages.kind, caption: clinicalImages.caption, takenOn: clinicalImages.takenOn, createdAt: clinicalImages.createdAt, mimeType: files.mimeType, originalName: files.originalName })
    .from(clinicalImages)
    .innerJoin(files, eq(files.id, clinicalImages.fileId))
    .where(and(eq(clinicalImages.referralId, r.id), isNull(clinicalImages.deletedAt)))
    .orderBy(asc(clinicalImages.createdAt));
  await recordAudit(db, { ...auditFromCtx(c), action: "referral.view", entityType: "referral", entityId: r.id });
  return {
    referral: r,
    side,
    ...names,
    images: images.map((i) => ({ ...i, url: clinicalImageUrl(i.fileId, c.userId) })),
  };
}

// ---------------------------------------------------------------------------
// Episode imaging («تصویربرداری تشخیصی» of a treatment episode), read-only: it arrives with the referral
// ---------------------------------------------------------------------------

async function loadEpisode(db: Executor, c: OrgContext, episodeId: string) {
  const eid = parseInput(z.uuid(), episodeId);
  const [e] = await db
    .select({ id: rehabilitationEpisodes.id, patientId: rehabilitationEpisodes.patientId, facilityId: rehabilitationEpisodes.facilityId })
    .from(rehabilitationEpisodes)
    .where(and(eq(rehabilitationEpisodes.id, eid), eq(rehabilitationEpisodes.organizationId, c.organizationId)));
  if (!e || !canAccessFacility(c, e.facilityId)) throw errors.notFound();
  return e;
}

export async function listEpisodeImages(ctx: AuthContext, episodeId: string) {
  const c = requireOrg(ctx, "episode.read");
  const db = getDb();
  const e = await loadEpisode(db, c, episodeId);
  const rows = await db
    .select({
      id: clinicalImages.id,
      fileId: clinicalImages.fileId,
      kind: clinicalImages.kind,
      caption: clinicalImages.caption,
      takenOn: clinicalImages.takenOn,
      createdAt: clinicalImages.createdAt,
      fromReferral: sql<boolean>`${clinicalImages.referralId} is not null`,
      mimeType: files.mimeType,
      originalName: files.originalName,
    })
    .from(clinicalImages)
    .innerJoin(files, eq(files.id, clinicalImages.fileId))
    .where(and(eq(clinicalImages.organizationId, c.organizationId), eq(clinicalImages.episodeId, e.id), isNull(clinicalImages.deletedAt)))
    .orderBy(asc(clinicalImages.createdAt));
  return rows.map((i) => ({ ...i, url: clinicalImageUrl(i.fileId, c.userId) }));
}

/** Facilities of the caller's center, for the accept form. */
export async function listOwnFacilities(ctx: AuthContext) {
  const c = requireOrg(ctx);
  const rows = await getDb()
    .select({ id: facilities.id, name: facilities.name })
    .from(facilities)
    .where(and(eq(facilities.organizationId, c.organizationId), eq(facilities.status, "active")))
    .orderBy(asc(facilities.name));
  return rows.filter((f) => canAccessFacility(c, f.id));
}
