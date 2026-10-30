import { and, desc, eq, gte, ilike, inArray, lt, or, sql } from "drizzle-orm";
import { z } from "zod";
import { auditFromCtx, recordAudit } from "@/modules/audit/service";
import { canAccessFacility, requireOrg, type AuthContext, type OrgContext } from "@/modules/auth/context";
import { getDb, type Executor } from "@/shared/db/client";
import { organizationCounters, owners, patientOwners, patients, rehabilitationEpisodes, treatmentSessions } from "@/shared/db/schema";
import {
  BIRTH_DATE_PRECISIONS,
  NEUTER_STATUSES,
  OWNER_RELATIONS,
  SEX_CODES,
  SPECIES_CODES,
} from "@/shared/db/schema/codes";
import { errors } from "@/shared/errors/app-error";
import {
  faText,
  mobile,
  optionalFaText,
  optionalIsoDate,
  optionalLongText,
  parseInput,
  toLatinDigits,
} from "@/shared/validation/text";

// ---------------------------------------------------------------------------
// Validation (requirements §6.1; legacy Admission form, docs/p1/01-legacy-logic.md §1.2)
// ---------------------------------------------------------------------------

const today = () => new Date().toISOString().slice(0, 10);

export const patientFields = z
  .object({
    name: faText(100),
    speciesCode: z.enum(SPECIES_CODES),
    speciesOther: optionalFaText(100),
    breed: optionalFaText(100),
    sexCode: z.enum(SEX_CODES).default("unknown"),
    neuterStatus: z.enum(NEUTER_STATUSES).default("unknown"),
    birthDate: optionalIsoDate(),
    birthDatePrecision: z.enum(BIRTH_DATE_PRECISIONS).optional(),
    // An empty field is "unknown", never zero (requirements: missing ≠ 0).
    estimatedAgeMonths: z.preprocess(
      (v) => (v === "" ? null : typeof v === "string" ? toLatinDigits(v) : v),
      z.coerce.number().int().min(0).max(600).nullish(),
    ),
    /** «سن» as typed («۳», «۸ ماه», «حدود ۵ سال»); a bare number is shown in years. */
    ageText: optionalFaText(50),
  })
  .transform((p) => ({
    ...p,
    speciesOther: p.speciesCode === "other" ? p.speciesOther : null,
    // A date without an explicit precision is exact; no date means unknown — never fabricated.
    birthDatePrecision: p.birthDate ? (p.birthDatePrecision === "estimated" ? "estimated" : "exact") : "unknown",
    estimatedAgeMonths: p.estimatedAgeMonths ?? null,
    ageText: p.ageText ?? null,
  }))
  .superRefine((p, ctx) => {
    if (p.speciesCode === "other" && !p.speciesOther) {
      ctx.addIssue({ code: "custom", path: ["speciesOther"], message: "نام گونه را بنویسید." });
    }
    if (p.birthDate && p.birthDate > today()) {
      ctx.addIssue({ code: "custom", path: ["birthDate"], message: "تاریخ تولد نمی‌تواند در آینده باشد." });
    }
  });

export const ownerFields = z.object({
  fullName: faText(200),
  // The legacy Admission «تحصیلات» field was removed at the owner's request (1 آبان 1405);
  // the column keeps old values but nothing reads or writes it any more.
  mobile: mobile(),
  phone: optionalFaText(30),
  address: optionalFaText(500),
  notes: optionalLongText(2000),
});

const ownerLink = z
  .object({
    ownerId: z.uuid().optional(),
    owner: ownerFields.optional(),
    relationCode: z.enum(OWNER_RELATIONS).default("owner"),
    isPrimary: z.boolean().default(false),
  })
  .refine((o) => Boolean(o.ownerId) !== Boolean(o.owner), {
    message: "برای هر صاحب یا شناسه صاحب موجود یا مشخصات صاحب جدید لازم است.",
  });

export const createPatientInput = z.object({
  patient: patientFields,
  owners: z.array(ownerLink).min(1, "حداقل یک صاحب لازم است.").max(5),
  /** Set after the user reviewed the suspected duplicates and still wants a new record. */
  confirmNew: z.boolean().default(false),
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function nextPatientCode(tx: Executor, organizationId: string): Promise<string> {
  const [row] = await tx
    .insert(organizationCounters)
    .values({ organizationId, counterKey: "patient", value: 1 })
    .onConflictDoUpdate({
      target: [organizationCounters.organizationId, organizationCounters.counterKey],
      set: { value: sql`${organizationCounters.value} + 1` },
    })
    .returning({ value: organizationCounters.value });
  return `P-${String(row.value).padStart(5, "0")}`;
}

export type DuplicateCandidate = {
  id: string;
  localPatientCode: string;
  name: string;
  speciesCode: string;
  ownerName: string | null;
};

/** Suspected duplicates: same name+species, or same species with an owner of the same mobile (§5.1). */
export async function findDuplicateCandidates(
  executor: Executor,
  organizationId: string,
  input: { name: string; speciesCode: string; ownerMobiles: string[] },
): Promise<DuplicateCandidate[]> {
  const byOwner =
    input.ownerMobiles.length > 0
      ? sql`exists (select 1 from ${patientOwners} po join ${owners} o on o.id = po.owner_id
                    where po.patient_id = ${patients.id} and o.mobile in (${sql.join(
                      input.ownerMobiles.map((m) => sql`${m}`),
                      sql`, `,
                    )}))`
      : sql`false`;
  return executor
    .select({
      id: patients.id,
      localPatientCode: patients.localPatientCode,
      name: patients.name,
      speciesCode: patients.speciesCode,
      ownerName: owners.fullName,
    })
    .from(patients)
    .leftJoin(patientOwners, and(eq(patientOwners.patientId, patients.id), eq(patientOwners.isPrimary, true)))
    .leftJoin(owners, eq(owners.id, patientOwners.ownerId))
    .where(
      and(
        eq(patients.organizationId, organizationId),
        eq(patients.speciesCode, input.speciesCode),
        sql`${patients.archivedAt} is null`,
        or(sql`lower(${patients.name}) = lower(${input.name})`, byOwner),
      ),
    )
    .limit(10);
}

async function loadPatient(executor: Executor, c: OrgContext, patientId: string) {
  const [p] = await executor
    .select()
    .from(patients)
    .where(and(eq(patients.id, patientId), eq(patients.organizationId, c.organizationId)));
  if (!p) throw errors.notFound();
  return p;
}

// ---------------------------------------------------------------------------
// Patients
// ---------------------------------------------------------------------------

export async function createPatient(ctx: AuthContext, raw: unknown) {
  const c = requireOrg(ctx, "patient.write");
  const input = parseInput(createPatientInput, raw);

  // Exactly one primary owner; default to the first.
  const links = input.owners.map((o, i) => ({ ...o, isPrimary: false, index: i }));
  const primaryIdx = Math.max(0, input.owners.findIndex((o) => o.isPrimary));
  links[primaryIdx].isPrimary = true;

  return getDb().transaction(async (tx) => {
    const existingOwnerIds = links.flatMap((l) => (l.ownerId ? [l.ownerId] : []));
    const existingOwners = existingOwnerIds.length
      ? await tx
          .select({ id: owners.id, mobile: owners.mobile })
          .from(owners)
          .where(and(eq(owners.organizationId, c.organizationId), inArray(owners.id, existingOwnerIds)))
      : [];
    if (existingOwners.length !== new Set(existingOwnerIds).size) throw errors.notFound();

    if (!input.confirmNew) {
      const mobiles = [...existingOwners.map((o) => o.mobile), ...links.flatMap((l) => (l.owner ? [l.owner.mobile] : []))];
      const candidates = await findDuplicateCandidates(tx, c.organizationId, {
        name: input.patient.name,
        speciesCode: input.patient.speciesCode,
        ownerMobiles: mobiles,
      });
      if (candidates.length > 0) {
        throw errors.conflict("DUPLICATE_PATIENT_SUSPECTED", "بیمار مشابهی قبلاً ثبت شده است. بررسی و تأیید کنید.", {
          candidates,
        });
      }
    }

    const localPatientCode = await nextPatientCode(tx, c.organizationId);
    const [patient] = await tx
      .insert(patients)
      .values({ ...input.patient, organizationId: c.organizationId, localPatientCode, createdBy: c.userId, updatedBy: c.userId })
      .returning({ id: patients.id, localPatientCode: patients.localPatientCode });

    for (const link of links) {
      let ownerId = link.ownerId;
      if (!ownerId && link.owner) {
        const [o] = await tx
          .insert(owners)
          .values({ ...link.owner, organizationId: c.organizationId, createdBy: c.userId, updatedBy: c.userId })
          .returning({ id: owners.id });
        ownerId = o.id;
      }
      await tx.insert(patientOwners).values({
        organizationId: c.organizationId,
        patientId: patient.id,
        ownerId: ownerId!,
        relationCode: link.relationCode,
        isPrimary: link.isPrimary,
      });
    }

    await recordAudit(tx, {
      ...auditFromCtx(c),
      action: "patient.create",
      entityType: "patient",
      entityId: patient.id,
      metadata: { confirmedDespiteDuplicates: input.confirmNew },
    });
    return patient;
  });
}

export const searchPatientsInput = z.object({
  q: z
    .string()
    .optional()
    .transform((v) => (v ? toLatinDigits(v).trim().replace(/[%_]/g, "") : undefined)),
  species: z.enum(SPECIES_CODES).optional(),
  ownerMobile: z
    .string()
    .optional()
    .transform((v) => (v ? toLatinDigits(v).replace(/\D/g, "") : undefined)),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z.uuid().optional(),
});

export async function searchPatients(ctx: AuthContext, raw: unknown) {
  const c = requireOrg(ctx, "patient.read");
  const input = parseInput(searchPatientsInput, raw ?? {});
  const rows = await getDb()
    .select({
      id: patients.id,
      localPatientCode: patients.localPatientCode,
      name: patients.name,
      speciesCode: patients.speciesCode,
      speciesOther: patients.speciesOther,
      breed: patients.breed,
      sexCode: patients.sexCode,
      ownerName: owners.fullName,
      ownerMobile: owners.mobile,
      createdAt: patients.createdAt,
    })
    .from(patients)
    .leftJoin(patientOwners, and(eq(patientOwners.patientId, patients.id), eq(patientOwners.isPrimary, true)))
    .leftJoin(owners, eq(owners.id, patientOwners.ownerId))
    .where(
      and(
        eq(patients.organizationId, c.organizationId),
        sql`${patients.archivedAt} is null`,
        input.q
          ? or(
              ilike(patients.name, `%${input.q}%`),
              ilike(patients.localPatientCode, `%${input.q}%`),
              ilike(owners.fullName, `%${input.q}%`),
            )
          : undefined,
        input.species ? eq(patients.speciesCode, input.species) : undefined,
        input.ownerMobile ? ilike(owners.mobile, `%${input.ownerMobile}%`) : undefined,
        input.cursor ? lt(patients.id, input.cursor) : undefined,
      ),
    )
    .orderBy(desc(patients.id))
    .limit(input.limit + 1);
  const hasMore = rows.length > input.limit;
  const items = hasMore ? rows.slice(0, input.limit) : rows;
  return { items, nextCursor: hasMore ? items[items.length - 1].id : null };
}

export async function getPatient(ctx: AuthContext, patientId: string) {
  const c = requireOrg(ctx, "patient.read");
  const id = parseInput(z.uuid(), patientId);
  const db = getDb();
  const patient = await loadPatient(db, c, id);
  const ownerRows = await db
    .select({
      id: owners.id,
      fullName: owners.fullName,
      mobile: owners.mobile,
      phone: owners.phone,
      address: owners.address,
      relationCode: patientOwners.relationCode,
      isPrimary: patientOwners.isPrimary,
    })
    .from(patientOwners)
    .innerJoin(owners, eq(owners.id, patientOwners.ownerId))
    .where(and(eq(patientOwners.patientId, id), eq(patientOwners.organizationId, c.organizationId)))
    .orderBy(desc(patientOwners.isPrimary));
  await recordAudit(db, { ...auditFromCtx(c), action: "patient.view", entityType: "patient", entityId: id });
  return { ...patient, owners: ownerRows };
}

export async function updatePatient(ctx: AuthContext, patientId: string, raw: unknown) {
  const c = requireOrg(ctx, "patient.write");
  const id = parseInput(z.uuid(), patientId);
  const db = getDb();
  const current = await loadPatient(db, c, id);
  // Re-validate the merged record so cross-field rules (species/other, birth date) still hold.
  const merged = parseInput(patientFields, { ...current, ...(raw as object) });
  await db.transaction(async (tx) => {
    await tx
      .update(patients)
      .set({ ...merged, updatedAt: new Date(), updatedBy: c.userId })
      .where(and(eq(patients.id, id), eq(patients.organizationId, c.organizationId)));
    await recordAudit(tx, { ...auditFromCtx(c), action: "patient.update", entityType: "patient", entityId: id });
  });
}

export const updatePatientRecordInput = z.object({
  patient: z.record(z.string(), z.unknown()),
  /** The primary owner being edited together with the patient (legacy Admission fields). */
  ownerId: z.uuid().optional(),
  owner: z.record(z.string(), z.unknown()).optional(),
});

/**
 * Patient edit page: the stable record and its primary owner in one transaction, validated
 * together so a bad owner field never leaves a half-saved record.
 */
export async function updatePatientRecord(ctx: AuthContext, patientId: string, raw: unknown) {
  const c = requireOrg(ctx, "patient.write");
  const id = parseInput(z.uuid(), patientId);
  const input = parseInput(updatePatientRecordInput, raw);
  if (input.owner) requireOrg(ctx, "owner.write");
  const db = getDb();
  const current = await loadPatient(db, c, id);
  const merged = parseInput(patientFields, { ...current, ...input.patient });
  // Field errors come back as "owner.x" so the form can place them.
  const ownerPatch = input.owner
    ? (() => {
        // Partial: only the fields the form sent change (e.g. notes is not on the form).
        const r = ownerFields.partial().safeParse(input.owner);
        if (!r.success) {
          throw errors.validation(r.error.issues.map((i) => ({ field: `owner.${i.path.join(".")}`, rule: i.code, message: i.message })));
        }
        return r.data;
      })()
    : null;
  await db.transaction(async (tx) => {
    await tx
      .update(patients)
      .set({ ...merged, updatedAt: new Date(), updatedBy: c.userId })
      .where(and(eq(patients.id, id), eq(patients.organizationId, c.organizationId)));
    await recordAudit(tx, { ...auditFromCtx(c), action: "patient.update", entityType: "patient", entityId: id });
    if (ownerPatch && input.ownerId) {
      const linked = await tx
        .select({ id: patientOwners.ownerId })
        .from(patientOwners)
        .where(and(eq(patientOwners.patientId, id), eq(patientOwners.ownerId, input.ownerId), eq(patientOwners.organizationId, c.organizationId)));
      if (linked.length === 0) throw errors.notFound();
      await tx
        .update(owners)
        .set({ ...ownerPatch, updatedAt: new Date(), updatedBy: c.userId })
        .where(and(eq(owners.id, input.ownerId), eq(owners.organizationId, c.organizationId)));
      await recordAudit(tx, { ...auditFromCtx(c), action: "owner.update", entityType: "owner", entityId: input.ownerId });
    }
  });
}

// ---------------------------------------------------------------------------
// Owners
// ---------------------------------------------------------------------------

export async function searchOwners(ctx: AuthContext, raw: unknown) {
  const c = requireOrg(ctx, "owner.read");
  const { q } = parseInput(z.object({ q: z.string().optional() }), raw ?? {});
  const term = q ? toLatinDigits(q).trim().replace(/[%_]/g, "") : "";
  return getDb()
    .select({ id: owners.id, fullName: owners.fullName, mobile: owners.mobile })
    .from(owners)
    .where(
      and(
        eq(owners.organizationId, c.organizationId),
        sql`${owners.archivedAt} is null`,
        term ? or(ilike(owners.fullName, `%${term}%`), ilike(owners.mobile, `%${term}%`)) : undefined,
      ),
    )
    .orderBy(owners.fullName)
    .limit(25);
}

export async function getOwner(ctx: AuthContext, ownerId: string) {
  const c = requireOrg(ctx, "owner.read");
  const id = parseInput(z.uuid(), ownerId);
  const db = getDb();
  const [owner] = await db
    .select()
    .from(owners)
    .where(and(eq(owners.id, id), eq(owners.organizationId, c.organizationId)));
  if (!owner) throw errors.notFound();
  const pets = await db
    .select({ id: patients.id, name: patients.name, localPatientCode: patients.localPatientCode, speciesCode: patients.speciesCode })
    .from(patientOwners)
    .innerJoin(patients, eq(patients.id, patientOwners.patientId))
    .where(and(eq(patientOwners.ownerId, id), eq(patientOwners.organizationId, c.organizationId)));
  return { ...owner, patients: pets };
}

export async function updateOwner(ctx: AuthContext, ownerId: string, raw: unknown) {
  const c = requireOrg(ctx, "owner.write");
  const id = parseInput(z.uuid(), ownerId);
  const patch = parseInput(ownerFields.partial(), raw);
  await getDb().transaction(async (tx) => {
    const updated = await tx
      .update(owners)
      .set({ ...patch, updatedAt: new Date(), updatedBy: c.userId })
      .where(and(eq(owners.id, id), eq(owners.organizationId, c.organizationId)))
      .returning({ id: owners.id });
    if (updated.length === 0) throw errors.notFound();
    await recordAudit(tx, { ...auditFromCtx(c), action: "owner.update", entityType: "owner", entityId: id });
  });
}

/**
 * «حذف پرونده» (center admin, or a therapist the admin allowed): the patient with every episode
 * and session disappears from the center's lists, reports and search; future appointments are
 * cancelled. Nothing is erased (migration 0024); the audit trail keeps who deleted it and why.
 */
export async function deletePatient(ctx: AuthContext, patientId: string, raw: unknown) {
  const c = requireOrg(ctx, "record.delete");
  const id = parseInput(z.uuid(), patientId);
  const input = parseInput(z.object({ reason: z.string().trim().min(3, "دلیل حذف را بنویسید.").max(1000) }), raw);
  await getDb().transaction(async (tx) => {
    const [p] = await tx
      .select({ id: patients.id })
      .from(patients)
      .where(and(eq(patients.id, id), eq(patients.organizationId, c.organizationId)))
      .for("update");
    if (!p) throw errors.notFound();
    const episodes = await tx
      .select({ id: rehabilitationEpisodes.id, facilityId: rehabilitationEpisodes.facilityId })
      .from(rehabilitationEpisodes)
      .where(and(eq(rehabilitationEpisodes.organizationId, c.organizationId), eq(rehabilitationEpisodes.patientId, id)));
    // A member limited to some branches cannot delete treatment recorded in another branch.
    if (episodes.some((e) => !canAccessFacility(c, e.facilityId))) {
      throw errors.forbidden("این پرونده دوره‌ی درمانی در شعبه‌ی دیگری دارد؛ حذف آن با مدیر مرکز است.");
    }
    const cancelled = await tx
      .update(treatmentSessions)
      .set({ status: "cancelled", cancelReason: "حذف پرونده بیمار", updatedAt: new Date(), updatedBy: c.userId })
      .where(
        and(
          eq(treatmentSessions.organizationId, c.organizationId),
          eq(treatmentSessions.patientId, id),
          eq(treatmentSessions.status, "scheduled"),
          gte(treatmentSessions.scheduledStart, new Date()),
        ),
      )
      .returning({ id: treatmentSessions.id });
    await tx.execute(sql`select soft_delete_patient(${c.organizationId}::uuid, ${id}::uuid, ${c.userId}::uuid)`);
    await recordAudit(tx, {
      ...auditFromCtx(c),
      action: "patient.delete",
      entityType: "patient",
      entityId: id,
      reason: input.reason,
      metadata: { episodes: episodes.length, cancelledSessions: cancelled.length },
    });
  });
}
