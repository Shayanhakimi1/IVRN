import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import {
  BODY_REGIONS,
  EXERCISE_STATUSES,
  FUNCTION_TRENDS,
  POST_SESSION_STATUSES,
  PROGRESS_RATINGS,
  SESSION_RESPONSES,
  SESSION_STATUSES,
  SIDE_CODES,
  TOLERANCE_CODES,
} from "./codes";
import { oneOf, pk, softDelete, tracking, tstz } from "./columns";
import { patients, rehabilitationEpisodes } from "./clinical";
import { exerciseGuides } from "./exercises";
import { facilities, organizations, users } from "./identity";

// docs/p1/03-data-model.md §3.6. The per-therapist overlap EXCLUDE constraint is created
// in the SQL migration (drizzle cannot express it).

/** One parameter of a modality: what to record and its allowed range. */
export type ModalityParameter = {
  key: string;
  labelFa: string;
  unit?: string;
  type: "number" | "option";
  min?: number;
  max?: number;
  step?: number;
  options?: { value: string; labelFa: string }[];
};

/** Modality catalog. organization_id NULL = shared system definition. */
export const modalityDefinitions = pgTable(
  "modality_definitions",
  {
    id: pk(),
    organizationId: uuid("organization_id").references(() => organizations.id),
    modalityCode: text("modality_code").notNull(),
    version: integer("version").notNull().default(1),
    labelFa: text("label_fa").notNull(),
    parameterSchema: jsonb("parameter_schema").$type<ModalityParameter[]>().notNull().default(sql`'[]'::jsonb`),
    status: text("status").notNull().default("active"),
    sortOrder: integer("sort_order").notNull().default(100),
    ...tracking(),
  },
  (t) => [
    unique("modality_definitions_code_uq").on(t.organizationId, t.modalityCode, t.version).nullsNotDistinct(),
    check("modality_definitions_status_chk", sql`${t.status} in ('active','retired')`),
  ],
);

/** A shared (system) service a center does not offer: hidden from its booking and price list. */
export const organizationHiddenModalities = pgTable(
  "organization_hidden_modalities",
  {
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    modalityDefinitionId: uuid("modality_definition_id")
      .notNull()
      .references(() => modalityDefinitions.id),
    hiddenAt: tstz("hidden_at").notNull().defaultNow(),
    hiddenBy: uuid("hidden_by")
      .notNull()
      .references(() => users.id),
  },
  (t) => [primaryKey({ name: "organization_hidden_modalities_pk", columns: [t.organizationId, t.modalityDefinitionId] })],
);

export const treatmentSessions = pgTable(
  "treatment_sessions",
  {
    id: pk(),
    organizationId: uuid("organization_id").notNull(),
    episodeId: uuid("episode_id").notNull(),
    patientId: uuid("patient_id").notNull(),
    facilityId: uuid("facility_id").notNull(),
    therapistId: uuid("therapist_id")
      .notNull()
      .references(() => users.id),
    scheduledStart: tstz("scheduled_start").notNull(),
    scheduledEnd: tstz("scheduled_end").notNull(),
    startedAt: tstz("started_at"),
    endedAt: tstz("ended_at"),
    status: text("status").notNull().default("scheduled"),
    cancelReason: text("cancel_reason"),
    overlapOverrideReason: text("overlap_override_reason"),
    preSessionNotes: text("pre_session_notes"),
    /** §6.5 «پیش از درمان»: new symptoms, functional status since the last visit, pain 0–10. */
    preNewSymptoms: text("pre_new_symptoms"),
    preFunctionStatus: text("pre_function_status"),
    prePainScore: integer("pre_pain_score"),
    toleranceCode: text("tolerance_code"),
    /** Approved prototype «پاسخ کلی بیمار» and «وضعیت پس از جلسه». */
    overallResponse: text("overall_response"),
    postSessionStatus: text("post_session_status"),
    responseNotes: text("response_notes"),
    adverseEvent: text("adverse_event"),
    /** §6.5 «دلیل توقف یا اصلاح پروتکل». */
    protocolChange: text("protocol_change"),
    /** Approved prototype «تمرین‌ها و دوز تمرین». */
    exerciseNotes: text("exercise_notes"),
    nextPlan: text("next_plan"),
    /** §6.5 «تاریخ پیگیری». */
    followUpDate: date("follow_up_date", { mode: "string" }),
    progressRating: text("progress_rating"),
    needsComprehensiveAssessment: boolean("needs_comprehensive_assessment").notNull().default(false),
    finalizedAt: tstz("finalized_at"),
    finalizedBy: uuid("finalized_by"),
    /** Booked together in one «نوبت‌دهی سری» (e.g. 10 sessions, twice a week); null for a single booking. */
    seriesId: uuid("series_id"),
    ...softDelete(),
    ...tracking(),
  },
  (t) => [
    unique("treatment_sessions_org_id_uq").on(t.organizationId, t.id),
    foreignKey({
      name: "treatment_sessions_episode_fk",
      columns: [t.organizationId, t.episodeId],
      foreignColumns: [rehabilitationEpisodes.organizationId, rehabilitationEpisodes.id],
    }),
    foreignKey({
      name: "treatment_sessions_patient_fk",
      columns: [t.organizationId, t.patientId],
      foreignColumns: [patients.organizationId, patients.id],
    }),
    foreignKey({
      name: "treatment_sessions_facility_fk",
      columns: [t.organizationId, t.facilityId],
      foreignColumns: [facilities.organizationId, facilities.id],
    }),
    check("treatment_sessions_time_chk", sql`${t.scheduledEnd} > ${t.scheduledStart}`),
    check("treatment_sessions_actual_time_chk", sql`${t.endedAt} is null or ${t.startedAt} is null or ${t.endedAt} > ${t.startedAt}`),
    check("treatment_sessions_status_chk", sql`${t.status} in (${oneOf(SESSION_STATUSES)})`),
    check(
      "treatment_sessions_cancel_reason_chk",
      sql`${t.status} not in ('cancelled','no_show') or (${t.cancelReason} is not null and length(trim(${t.cancelReason})) > 0)`,
    ),
    check("treatment_sessions_finalized_chk", sql`${t.finalizedAt} is null or ${t.status} = 'completed'`),
    check(
      "treatment_sessions_tolerance_chk",
      sql`${t.toleranceCode} is null or ${t.toleranceCode} in (${oneOf(TOLERANCE_CODES)})`,
    ),
    check("treatment_sessions_response_chk", sql`${t.overallResponse} is null or ${t.overallResponse} in (${oneOf(SESSION_RESPONSES)})`),
    check("treatment_sessions_post_status_chk", sql`${t.postSessionStatus} is null or ${t.postSessionStatus} in (${oneOf(POST_SESSION_STATUSES)})`),
    check("treatment_sessions_function_chk", sql`${t.preFunctionStatus} is null or ${t.preFunctionStatus} in (${oneOf(FUNCTION_TRENDS)})`),
    check("treatment_sessions_pre_pain_chk", sql`${t.prePainScore} is null or ${t.prePainScore} between 0 and 10`),
    check(
      "treatment_sessions_progress_chk",
      sql`${t.progressRating} is null or ${t.progressRating} in (${oneOf(PROGRESS_RATINGS)})`,
    ),
    index("treatment_sessions_calendar_idx").on(t.organizationId, t.therapistId, t.scheduledStart),
    index("treatment_sessions_episode_idx").on(t.organizationId, t.episodeId, t.scheduledStart),
    index("treatment_sessions_day_idx").on(t.organizationId, t.scheduledStart),
    index("treatment_sessions_series_idx").on(t.organizationId, t.seriesId).where(sql`${t.seriesId} is not null`),
  ],
);

export const sessionModalities = pgTable(
  "session_modalities",
  {
    id: pk(),
    organizationId: uuid("organization_id").notNull(),
    sessionId: uuid("session_id").notNull(),
    modalityDefinitionId: uuid("modality_definition_id")
      .notNull()
      .references(() => modalityDefinitions.id),
    regionCode: text("region_code"),
    sideCode: text("side_code"),
    prescribedParameters: jsonb("prescribed_parameters").$type<Record<string, number | string>>().notNull().default(sql`'{}'::jsonb`),
    performedParameters: jsonb("performed_parameters").$type<Record<string, number | string>>().notNull().default(sql`'{}'::jsonb`),
    responseCode: text("response_code"),
    notes: text("notes"),
    /** Legacy MedServiceReg «ارزیابی پیشرفت» per service (excellent/good/stable/poor). */
    progressRating: text("progress_rating"),
    /** Legacy «زمان تمرین» (minutes). */
    exerciseMinutes: integer("exercise_minutes"),
    /** Legacy «هزینه» (rial); recorded only, no financial reports (D-18). */
    feeAmount: bigint("fee_amount", { mode: "number" }),
    ...tracking(),
  },
  (t) => [
    foreignKey({
      name: "session_modalities_session_fk",
      columns: [t.organizationId, t.sessionId],
      foreignColumns: [treatmentSessions.organizationId, treatmentSessions.id],
    }),
    check("session_modalities_region_chk", sql`${t.regionCode} is null or ${t.regionCode} in (${oneOf(BODY_REGIONS)})`),
    check("session_modalities_side_chk", sql`${t.sideCode} is null or ${t.sideCode} in (${oneOf(SIDE_CODES)})`),
    check("session_modalities_response_chk", sql`${t.responseCode} is null or ${t.responseCode} in (${oneOf(TOLERANCE_CODES)})`),
    check("session_modalities_progress_chk", sql`${t.progressRating} is null or ${t.progressRating} in (${oneOf(PROGRESS_RATINGS)})`),
    check("session_modalities_minutes_chk", sql`${t.exerciseMinutes} is null or ${t.exerciseMinutes} between 1 and 600`),
    check("session_modalities_fee_chk", sql`${t.feeAmount} is null or ${t.feeAmount} >= 0`),
    index("session_modalities_session_idx").on(t.organizationId, t.sessionId),
  ],
);

export const homeExercisePrescriptions = pgTable(
  "home_exercise_prescriptions",
  {
    id: pk(),
    organizationId: uuid("organization_id").notNull(),
    episodeId: uuid("episode_id").notNull(),
    sessionId: uuid("session_id"),
    /** The center's training video/photo guide for this exercise (shown on the owner's link). */
    guideId: uuid("guide_id"),
    exerciseName: text("exercise_name").notNull(),
    instructions: text("instructions"),
    sets: integer("sets"),
    repetitions: integer("repetitions"),
    durationMinutes: integer("duration_minutes"),
    timesPerDay: integer("times_per_day"),
    /** Legacy «تعداد جلسات». */
    sessionsCount: integer("sessions_count"),
    startDate: date("start_date", { mode: "string" }).notNull(),
    endDate: date("end_date", { mode: "string" }),
    status: text("status").notNull().default("active"),
    stoppedReason: text("stopped_reason"),
    ...tracking(),
  },
  (t) => [
    foreignKey({
      name: "home_exercises_episode_fk",
      columns: [t.organizationId, t.episodeId],
      foreignColumns: [rehabilitationEpisodes.organizationId, rehabilitationEpisodes.id],
    }),
    foreignKey({
      name: "home_exercises_session_fk",
      columns: [t.organizationId, t.sessionId],
      foreignColumns: [treatmentSessions.organizationId, treatmentSessions.id],
    }),
    foreignKey({
      name: "home_exercises_guide_fk",
      columns: [t.organizationId, t.guideId],
      foreignColumns: [exerciseGuides.organizationId, exerciseGuides.id],
    }),
    check("home_exercises_status_chk", sql`${t.status} in (${oneOf(EXERCISE_STATUSES)})`),
    check("home_exercises_stop_chk", sql`${t.status} <> 'stopped' or ${t.stoppedReason} is not null`),
    check("home_exercises_dates_chk", sql`${t.endDate} is null or ${t.endDate} >= ${t.startDate}`),
    check(
      "home_exercises_numbers_chk",
      sql`coalesce(${t.sets}, 1) between 1 and 50 and coalesce(${t.repetitions}, 1) between 1 and 500 and coalesce(${t.durationMinutes}, 1) between 1 and 240 and coalesce(${t.timesPerDay}, 1) between 1 and 12 and coalesce(${t.sessionsCount}, 1) between 1 and 365`,
    ),
    index("home_exercises_episode_idx").on(t.organizationId, t.episodeId),
  ],
);

