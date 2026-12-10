import { sql } from "drizzle-orm";
import { check, date, foreignKey, index, integer, jsonb, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { IMAGING_KINDS, REFERRAL_STATUSES } from "./codes";
import { oneOf, pk, tracking, tstz } from "./columns";
import { patients, rehabilitationEpisodes } from "./clinical";
import { files } from "./files";
import { facilities, organizations, users } from "./identity";

/**
 * A referral for physiotherapy (decision D-23): from a surgery department or an outside clinic
 * (source organization) to a physiotherapy center (target organization; may be the same one).
 * It is the only record two organizations share. Patient and episode are created in the target
 * organization only when it accepts, so tenant isolation of clinical records stays intact.
 */
export type ReferralPayload = {
  patient: Record<string, unknown>;
  owner: Record<string, unknown>;
  clinical: Record<string, unknown>;
};

export const referrals = pgTable(
  "referrals",
  {
    id: pk(),
    sourceOrganizationId: uuid("source_organization_id")
      .notNull()
      .references(() => organizations.id),
    targetOrganizationId: uuid("target_organization_id")
      .notNull()
      .references(() => organizations.id),
    targetFacilityId: uuid("target_facility_id"),
    /** Preferred physiotherapist in the target center (optional). */
    targetTherapistId: uuid("target_therapist_id").references(() => users.id),
    status: text("status").notNull().default("submitted"),
    petName: text("pet_name").notNull(),
    ownerName: text("owner_name").notNull(),
    /** Admission-form fields as submitted (validated by the same schemas as admission). */
    payload: jsonb("payload").$type<ReferralPayload>().notNull(),
    referrerNote: text("referrer_note"),
    submittedAt: tstz("submitted_at").notNull().defaultNow(),
    decidedAt: tstz("decided_at"),
    decidedBy: uuid("decided_by"),
    decisionReason: text("decision_reason"),
    acceptedPatientId: uuid("accepted_patient_id"),
    acceptedEpisodeId: uuid("accepted_episode_id"),
    /** Follow-up reminder delay (7 or 14 days) chosen by the receiving center or therapist. */
    followupDays: integer("followup_days"),
    /** Local YYYY-MM-DD date in the target center's timezone when follow-up was scheduled. */
    followupBaseDate: date("followup_base_date", { mode: "string" }),
    followupSetAt: tstz("followup_set_at"),
    followupSetBy: uuid("followup_set_by").references(() => users.id),
    followupSentCount: integer("followup_sent_count").notNull().default(0),
    followupLastSentAt: tstz("followup_last_sent_at"),
    followupLastSentDate: date("followup_last_sent_date", { mode: "string" }),
    ...tracking(),
  },
  (t) => [
    foreignKey({ name: "referrals_target_facility_fk", columns: [t.targetOrganizationId, t.targetFacilityId], foreignColumns: [facilities.organizationId, facilities.id] }),
    foreignKey({ name: "referrals_patient_fk", columns: [t.targetOrganizationId, t.acceptedPatientId], foreignColumns: [patients.organizationId, patients.id] }),
    foreignKey({
      name: "referrals_episode_fk",
      columns: [t.targetOrganizationId, t.acceptedEpisodeId],
      foreignColumns: [rehabilitationEpisodes.organizationId, rehabilitationEpisodes.id],
    }),
    check("referrals_status_chk", sql`${t.status} in (${oneOf(REFERRAL_STATUSES)})`),
    check("referrals_declined_chk", sql`${t.status} <> 'declined' or length(trim(coalesce(${t.decisionReason}, ''))) > 0`),
    check("referrals_accepted_chk", sql`${t.status} <> 'accepted' or ${t.acceptedEpisodeId} is not null`),
    check("referrals_followup_days_chk", sql`${t.followupDays} is null or ${t.followupDays} in (7, 14)`),
    check("referrals_followup_count_chk", sql`${t.followupSentCount} >= 0`),
    index("referrals_inbox_idx").on(t.targetOrganizationId, t.status, t.submittedAt),
    index("referrals_sent_idx").on(t.sourceOrganizationId, t.createdBy, t.submittedAt),
    index("referrals_followup_idx").on(t.targetOrganizationId, t.followupBaseDate).where(sql`${t.status} = 'submitted' and ${t.followupDays} is not null`),
  ],
);

/**
 * «تصویربرداری تشخیصی»: radiographs, ultrasound, echo, CT, MRI… of a referral and, once
 * accepted, of the episode. Owned by the treating (target) organization.
 */
export const clinicalImages = pgTable(
  "clinical_images",
  {
    id: pk(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    fileId: uuid("file_id")
      .notNull()
      .unique("clinical_images_file_uq")
      .references(() => files.id),
    referralId: uuid("referral_id").references(() => referrals.id),
    patientId: uuid("patient_id"),
    episodeId: uuid("episode_id"),
    kind: text("kind").notNull(),
    caption: text("caption"),
    takenOn: date("taken_on", { mode: "string" }),
    uploadedBy: uuid("uploaded_by").notNull(),
    createdAt: tstz("created_at").notNull().defaultNow(),
    deletedAt: tstz("deleted_at"),
    deletedBy: uuid("deleted_by"),
  },
  (t) => [
    foreignKey({ name: "clinical_images_patient_fk", columns: [t.organizationId, t.patientId], foreignColumns: [patients.organizationId, patients.id] }),
    foreignKey({
      name: "clinical_images_episode_fk",
      columns: [t.organizationId, t.episodeId],
      foreignColumns: [rehabilitationEpisodes.organizationId, rehabilitationEpisodes.id],
    }),
    check("clinical_images_kind_chk", sql`${t.kind} in (${oneOf(IMAGING_KINDS)})`),
    check("clinical_images_owner_chk", sql`${t.referralId} is not null or ${t.episodeId} is not null`),
    index("clinical_images_episode_idx").on(t.organizationId, t.episodeId).where(sql`${t.deletedAt} is null`),
    index("clinical_images_referral_idx").on(t.referralId).where(sql`${t.deletedAt} is null`),
  ],
);
