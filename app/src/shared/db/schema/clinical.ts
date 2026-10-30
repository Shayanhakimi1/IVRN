import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import {
  BIRTH_DATE_PRECISIONS,
  CLINICAL_TRACKS,
  EPISODE_STATUSES,
  LIMB_CODES,
  NEUTER_STATUSES,
  OWNER_RELATIONS,
  REFERRAL_SOURCES,
  SEX_CODES,
  SPECIES_CODES,
  TARGET_BODY_CODES,
  TRACK_CHOICES,
} from "./codes";
import { oneOf, pk, softDelete, tracking, tstz } from "./columns";
import { facilities, organizations, users } from "./identity";

// Every organization-owned table has UNIQUE (organization_id, id) and children reference
// (organization_id, parent_id), so cross-organization links are impossible at the database
// level (requirements §8.2).

export const owners = pgTable(
  "owners",
  {
    id: pk(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    fullName: text("full_name").notNull(),
    mobile: text("mobile").notNull(),
    phone: text("phone"),
    address: text("address"),
    /** Legacy Admission «تحصیلات» of the guardian. */
    education: text("education"),
    contactPreferences: jsonb("contact_preferences")
      .notNull()
      .default(sql`'{}'::jsonb`),
    notes: text("notes"),
    archivedAt: tstz("archived_at"),
    ...tracking(),
  },
  (t) => [
    unique("owners_org_id_uq").on(t.organizationId, t.id),
    index("owners_org_mobile_idx").on(t.organizationId, t.mobile),
  ],
);

export const patients = pgTable(
  "patients",
  {
    id: pk(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    localPatientCode: text("local_patient_code").notNull(),
    name: text("name").notNull(),
    speciesCode: text("species_code").notNull(),
    speciesOther: text("species_other"),
    breed: text("breed"),
    sexCode: text("sex_code").notNull().default("unknown"),
    neuterStatus: text("neuter_status").notNull().default("unknown"),
    birthDate: date("birth_date", { mode: "string" }),
    birthDatePrecision: text("birth_date_precision").notNull().default("unknown"),
    /** Superseded by age_text (owner, 9 آبان ۱۴۰۵); kept for the old rows and exports. */
    estimatedAgeMonths: integer("estimated_age_months"),
    /** «سن» as typed; a bare number is shown in years («۳ سال»), anything else as written. */
    ageText: text("age_text"),
    archivedAt: tstz("archived_at"),
    ...softDelete(),
    ...tracking(),
  },
  (t) => [
    unique("patients_org_id_uq").on(t.organizationId, t.id),
    unique("patients_org_code_uq").on(t.organizationId, t.localPatientCode),
    check("patients_species_chk", sql`${t.speciesCode} in (${oneOf(SPECIES_CODES)})`),
    check(
      "patients_species_other_chk",
      sql`(${t.speciesCode} = 'other') = (${t.speciesOther} is not null and length(trim(${t.speciesOther})) > 0)`,
    ),
    check("patients_sex_chk", sql`${t.sexCode} in (${oneOf(SEX_CODES)})`),
    check("patients_neuter_chk", sql`${t.neuterStatus} in (${oneOf(NEUTER_STATUSES)})`),
    check(
      "patients_birth_precision_chk",
      sql`${t.birthDatePrecision} in (${oneOf(BIRTH_DATE_PRECISIONS)})`,
    ),
    // No fabricated birth dates (requirements §6.1).
    check(
      "patients_birth_date_chk",
      sql`(${t.birthDatePrecision} = 'unknown') = (${t.birthDate} is null)`,
    ),
    check(
      "patients_age_months_chk",
      sql`${t.estimatedAgeMonths} is null or ${t.estimatedAgeMonths} between 0 and 600`,
    ),
    index("patients_dup_lookup_idx").on(t.organizationId, sql`lower(${t.name})`, t.speciesCode),
  ],
);

export const patientOwners = pgTable(
  "patient_owners",
  {
    organizationId: uuid("organization_id").notNull(),
    patientId: uuid("patient_id").notNull(),
    ownerId: uuid("owner_id").notNull(),
    relationCode: text("relation_code").notNull().default("owner"),
    isPrimary: boolean("is_primary").notNull().default(false),
    createdAt: tstz("created_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: "patient_owners_pk", columns: [t.patientId, t.ownerId] }),
    foreignKey({
      name: "patient_owners_patient_fk",
      columns: [t.organizationId, t.patientId],
      foreignColumns: [patients.organizationId, patients.id],
    }),
    foreignKey({
      name: "patient_owners_owner_fk",
      columns: [t.organizationId, t.ownerId],
      foreignColumns: [owners.organizationId, owners.id],
    }),
    check("patient_owners_relation_chk", sql`${t.relationCode} in (${oneOf(OWNER_RELATIONS)})`),
    uniqueIndex("patient_owners_one_primary_uq").on(t.patientId).where(sql`${t.isPrimary}`),
    index("patient_owners_owner_idx").on(t.organizationId, t.ownerId),
  ],
);

export const rehabilitationEpisodes = pgTable(
  "rehabilitation_episodes",
  {
    id: pk(),
    organizationId: uuid("organization_id").notNull(),
    patientId: uuid("patient_id").notNull(),
    facilityId: uuid("facility_id").notNull(),
    /** The single ticked track, or «combined» when several are ticked (see `tracks`). */
    primaryTrack: text("primary_track").notNull(),
    /** «مسیر بالینی»: every ticked track, e.g. neurology and orthopedics together. */
    tracks: text("tracks")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    diagnosisText: text("diagnosis_text").notNull(),
    diagnosisCode: text("diagnosis_code"),
    referralSource: text("referral_source"),
    /** The first of target_body_codes (legacy «عضو هدف» was a single choice). */
    targetBodyCode: text("target_body_code"),
    /** «عضو هدف», several allowed (owner, 9 آبان ۱۴۰۵); affected_limbs is derived from it. */
    targetBodyCodes: text("target_body_codes")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** Legacy «وزن» at admission (kg). */
    weightKg: numeric("weight_kg", { precision: 5, scale: 2 }),
    affectedLimbs: text("affected_limbs")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    startDate: date("start_date", { mode: "string" }).notNull(),
    onsetDate: date("onset_date", { mode: "string" }),
    surgeryDate: date("surgery_date", { mode: "string" }),
    /** Legacy «عمل جراحی انجام شده». */
    surgeryPerformed: text("surgery_performed"),
    surgeryDescription: text("surgery_description"),
    historyText: text("history_text"),
    findingsText: text("findings_text"),
    comorbidities: jsonb("comorbidities")
      .notNull()
      .default(sql`'[]'::jsonb`),
    medications: text("medications"),
    /** When the declared medications were last reviewed (requirements §6.1 `episode.medications`). */
    medicationsReviewedOn: date("medications_reviewed_on", { mode: "string" }),
    /** Legacy «Prescription». */
    prescription: text("prescription"),
    precautions: text("precautions"),
    notes: text("notes"),
    status: text("status").notNull().default("active"),
    endDate: date("end_date", { mode: "string" }),
    dischargeReason: text("discharge_reason"),
    responsibleClinicianId: uuid("responsible_clinician_id").references(() => users.id),
    ...softDelete(),
    ...tracking(),
  },
  (t) => [
    unique("rehabilitation_episodes_org_id_uq").on(t.organizationId, t.id),
    foreignKey({
      name: "rehabilitation_episodes_patient_fk",
      columns: [t.organizationId, t.patientId],
      foreignColumns: [patients.organizationId, patients.id],
    }),
    foreignKey({
      name: "rehabilitation_episodes_facility_fk",
      columns: [t.organizationId, t.facilityId],
      foreignColumns: [facilities.organizationId, facilities.id],
    }),
    check("rehabilitation_episodes_track_chk", sql`${t.primaryTrack} in (${oneOf(CLINICAL_TRACKS)})`),
    check("rehabilitation_episodes_status_chk", sql`${t.status} in (${oneOf(EPISODE_STATUSES)})`),
    check(
      "rehabilitation_episodes_referral_chk",
      sql`${t.referralSource} is null or ${t.referralSource} in (${oneOf(REFERRAL_SOURCES)})`,
    ),
    check(
      "rehabilitation_episodes_limbs_chk",
      sql`${t.affectedLimbs} <@ array[${oneOf(LIMB_CODES)}]::text[]`,
    ),
    check(
      "rehabilitation_episodes_target_chk",
      sql`${t.targetBodyCode} is null or ${t.targetBodyCode} in (${oneOf(TARGET_BODY_CODES)})`,
    ),
    check("rehabilitation_episodes_targets_chk", sql`${t.targetBodyCodes} <@ array[${oneOf(TARGET_BODY_CODES)}]::text[]`),
    check("rehabilitation_episodes_tracks_chk", sql`${t.tracks} <@ array[${oneOf(TRACK_CHOICES)}]::text[]`),
    check("rehabilitation_episodes_weight_chk", sql`${t.weightKg} is null or (${t.weightKg} > 0 and ${t.weightKg} < 1000)`),
    check(
      "rehabilitation_episodes_dates_chk",
      sql`${t.endDate} is null or ${t.endDate} >= ${t.startDate}`,
    ),
    check(
      "rehabilitation_episodes_discharge_chk",
      sql`${t.status} <> 'discharged' or (${t.endDate} is not null and ${t.dischargeReason} is not null)`,
    ),
    check("rehabilitation_episodes_diagnosis_chk", sql`length(trim(${t.diagnosisText})) > 0`),
    // requirements §8.4
    index("rehabilitation_episodes_lookup_idx").on(t.organizationId, t.patientId, t.status, t.startDate),
    index("rehabilitation_episodes_active_idx").on(t.organizationId, t.status, t.facilityId),
  ],
);
