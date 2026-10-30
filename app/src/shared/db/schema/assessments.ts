import { sql } from "drizzle-orm";
import { boolean, check, date, foreignKey, index, integer, jsonb, numeric, pgTable, text, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import {
  ASSESSMENT_KINDS,
  ASSESSMENT_STATUSES,
  BETTERMENT_DIRECTIONS,
  DEFINITION_STATUSES,
  FIELD_TYPES,
  GAIT_CONTEXTS,
  GOAL_STATUSES,
  LIMB_CODES,
  MEASURE_DATA_TYPES,
  MISSING_REASONS,
  REPEAT_PER,
  SIDE_CODES,
  TEMPLATE_STATUSES,
  TEMPLATE_TRACKS,
  VERSION_STATUSES,
} from "./codes";
import { oneOf, pk, tracking, tstz } from "./columns";
import { patients, rehabilitationEpisodes } from "./clinical";
import { facilities, organizations } from "./identity";
import { treatmentSessions } from "./sessions";

// docs/p1/03-data-model.md §3.5 (measures and form builder) and §3.6 (goals).
// Immutability after publish/finalize is enforced by triggers in the SQL migration.

/** One level of an ordinal scale. `value` is the level number; `code` is what gets stored. */
export type MeasureOption = { code: string; value: number; labelFa: string; definitionFa?: string | null };

export const clinicalMeasureDefinitions = pgTable(
  "clinical_measure_definitions",
  {
    id: pk(),
    /** NULL = shared definition (seeded); otherwise the organization's own. */
    organizationId: uuid("organization_id").references(() => organizations.id),
    measureCode: text("measure_code").notNull(),
    scaleVersion: integer("scale_version").notNull().default(1),
    labelFa: text("label_fa").notNull(),
    dataType: text("data_type").notNull(),
    unitCode: text("unit_code"),
    min: numeric("min", { mode: "number" }),
    max: numeric("max", { mode: "number" }),
    decimals: integer("decimals").notNull().default(0),
    options: jsonb("options").$type<MeasureOption[]>().notNull().default(sql`'[]'::jsonb`),
    directionOfBetterment: text("direction_of_betterment").notNull().default("none"),
    /** Guide text shown next to the scale (e.g. what each BCS level means). */
    definitionFa: text("definition_fa"),
    /** Internal, not externally validated scale (the legacy CaseControl scales). */
    isInternalScale: boolean("is_internal_scale").notNull().default(false),
    sourceReference: text("source_reference"),
    status: text("status").notNull().default("draft"),
    publishedAt: tstz("published_at"),
    publishedBy: uuid("published_by"),
    ...tracking(),
  },
  (t) => [
    unique("measure_definitions_code_uq").on(t.organizationId, t.measureCode, t.scaleVersion).nullsNotDistinct(),
    check("measure_definitions_type_chk", sql`${t.dataType} in (${oneOf(MEASURE_DATA_TYPES)})`),
    check("measure_definitions_direction_chk", sql`${t.directionOfBetterment} in (${oneOf(BETTERMENT_DIRECTIONS)})`),
    check("measure_definitions_status_chk", sql`${t.status} in (${oneOf(DEFINITION_STATUSES)})`),
    check("measure_definitions_code_chk", sql`${t.measureCode} ~ '^[a-z][a-z0-9_]{1,62}$'`),
    check("measure_definitions_range_chk", sql`${t.min} is null or ${t.max} is null or ${t.min} <= ${t.max}`),
    check("measure_definitions_decimals_chk", sql`${t.decimals} between 0 and 4`),
    check("measure_definitions_published_chk", sql`${t.status} <> 'published' or ${t.publishedAt} is not null`),
  ],
);

export const assessmentTemplates = pgTable(
  "assessment_templates",
  {
    id: pk(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    trackCode: text("track_code").notNull(),
    nameFa: text("name_fa").notNull(),
    descriptionFa: text("description_fa"),
    status: text("status").notNull().default("active"),
    ...tracking(),
  },
  (t) => [
    unique("assessment_templates_org_id_uq").on(t.organizationId, t.id),
    check("assessment_templates_track_chk", sql`${t.trackCode} in (${oneOf(TEMPLATE_TRACKS)})`),
    check("assessment_templates_status_chk", sql`${t.status} in (${oneOf(TEMPLATE_STATUSES)})`),
  ],
);

/** Frozen form definition, as published (rendering and validation read only this). */
export type TemplateSnapshot = {
  templateId: string;
  versionNumber: number;
  nameFa: string;
  trackCode: string;
  sections: { key: string; labelFa: string }[];
  fields: SnapshotField[];
};
export type Condition =
  | { field: string; op: "eq" | "neq"; value: string | number | boolean }
  | { field: string; op: "in" | "not_in"; value: (string | number)[] }
  | { field: string; op: "gt" | "gte" | "lt" | "lte"; value: number }
  | { field: string; op: "filled" | "empty" }
  | { all: Condition[] }
  | { any: Condition[] };
export type FieldOption = { code: string; labelFa: string };
export type SnapshotField = {
  id: string;
  key: string;
  section: string;
  order: number;
  type: (typeof FIELD_TYPES)[number];
  labelFa: string;
  helpFa: string | null;
  /** Placeholder example; absent in snapshots published before it existed. */
  exampleFa?: string | null;
  unit: string | null;
  options: FieldOption[];
  validation: { min?: number; max?: number; decimals?: number; maxLength?: number };
  /** null = optional; true = always required; a condition = required when it holds. */
  required: true | Condition | null;
  visibleWhen: Condition | null;
  measure: { id: string; code: string; scaleVersion: number; labelFa: string; dataType: string; unit: string | null; options: MeasureOption[]; min: number | null; max: number | null; decimals: number; definitionFa: string | null } | null;
  repeatPer: (typeof REPEAT_PER)[number];
};

export const assessmentTemplateVersions = pgTable(
  "assessment_template_versions",
  {
    id: pk(),
    organizationId: uuid("organization_id").notNull(),
    templateId: uuid("template_id").notNull(),
    versionNumber: integer("version_number").notNull(),
    status: text("status").notNull().default("draft"),
    sections: jsonb("sections").$type<{ key: string; labelFa: string }[]>().notNull().default(sql`'[]'::jsonb`),
    schemaSnapshot: jsonb("schema_snapshot").$type<TemplateSnapshot>(),
    publishedAt: tstz("published_at"),
    publishedBy: uuid("published_by"),
    ...tracking(),
  },
  (t) => [
    unique("template_versions_org_id_uq").on(t.organizationId, t.id),
    unique("template_versions_number_uq").on(t.templateId, t.versionNumber),
    foreignKey({
      name: "template_versions_template_fk",
      columns: [t.organizationId, t.templateId],
      foreignColumns: [assessmentTemplates.organizationId, assessmentTemplates.id],
    }),
    check("template_versions_status_chk", sql`${t.status} in (${oneOf(VERSION_STATUSES)})`),
    check(
      "template_versions_published_chk",
      sql`${t.status} <> 'published' or (${t.schemaSnapshot} is not null and ${t.publishedAt} is not null)`,
    ),
  ],
);

export const assessmentFields = pgTable(
  "assessment_fields",
  {
    id: pk(),
    organizationId: uuid("organization_id").notNull(),
    templateVersionId: uuid("template_version_id").notNull(),
    fieldKey: text("field_key").notNull(),
    sectionKey: text("section_key").notNull(),
    displayOrder: integer("display_order").notNull().default(0),
    dataType: text("data_type").notNull(),
    labelFa: text("label_fa").notNull(),
    helpTextFa: text("help_text_fa"),
    /** Example shown inside the empty input (placeholder), e.g. «مثلاً ۲۴٫۵» or a sample note. */
    exampleFa: text("example_fa"),
    requiredRule: jsonb("required_rule").$type<true | Condition | null>(),
    unitCode: text("unit_code"),
    options: jsonb("options").$type<FieldOption[]>().notNull().default(sql`'[]'::jsonb`),
    validation: jsonb("validation").$type<SnapshotField["validation"]>().notNull().default(sql`'{}'::jsonb`),
    visibilityRule: jsonb("visibility_rule").$type<Condition | null>(),
    measureDefinitionId: uuid("measure_definition_id").references(() => clinicalMeasureDefinitions.id),
    repeatPer: text("repeat_per").notNull().default("none"),
    ...tracking(),
  },
  (t) => [
    unique("assessment_fields_key_uq").on(t.templateVersionId, t.fieldKey),
    foreignKey({
      name: "assessment_fields_version_fk",
      columns: [t.organizationId, t.templateVersionId],
      foreignColumns: [assessmentTemplateVersions.organizationId, assessmentTemplateVersions.id],
    }),
    check("assessment_fields_key_chk", sql`${t.fieldKey} ~ '^[a-z][a-z0-9_]{1,62}$'`),
    check("assessment_fields_type_chk", sql`${t.dataType} in (${oneOf(FIELD_TYPES)})`),
    check("assessment_fields_repeat_chk", sql`${t.repeatPer} in (${oneOf(REPEAT_PER)})`),
    check(
      "assessment_fields_measure_chk",
      sql`(${t.dataType} = 'measurement') = (${t.measureDefinitionId} is not null)`,
    ),
  ],
);

export const assessments = pgTable(
  "assessments",
  {
    id: pk(),
    organizationId: uuid("organization_id").notNull(),
    patientId: uuid("patient_id").notNull(),
    episodeId: uuid("episode_id").notNull(),
    facilityId: uuid("facility_id").notNull(),
    templateVersionId: uuid("template_version_id").notNull(),
    kind: text("kind").notNull(),
    sessionId: uuid("session_id"),
    status: text("status").notNull().default("draft"),
    assessedAt: tstz("assessed_at").notNull().defaultNow(),
    assessedBy: uuid("assessed_by").notNull(),
    finalizedAt: tstz("finalized_at"),
    finalizedBy: uuid("finalized_by"),
    ...tracking(),
  },
  (t) => [
    unique("assessments_org_id_uq").on(t.organizationId, t.id),
    foreignKey({ name: "assessments_episode_fk", columns: [t.organizationId, t.episodeId], foreignColumns: [rehabilitationEpisodes.organizationId, rehabilitationEpisodes.id] }),
    foreignKey({ name: "assessments_patient_fk", columns: [t.organizationId, t.patientId], foreignColumns: [patients.organizationId, patients.id] }),
    foreignKey({ name: "assessments_facility_fk", columns: [t.organizationId, t.facilityId], foreignColumns: [facilities.organizationId, facilities.id] }),
    foreignKey({
      name: "assessments_version_fk",
      columns: [t.organizationId, t.templateVersionId],
      foreignColumns: [assessmentTemplateVersions.organizationId, assessmentTemplateVersions.id],
    }),
    foreignKey({ name: "assessments_session_fk", columns: [t.organizationId, t.sessionId], foreignColumns: [treatmentSessions.organizationId, treatmentSessions.id] }),
    check("assessments_kind_chk", sql`${t.kind} in (${oneOf(ASSESSMENT_KINDS)})`),
    check("assessments_status_chk", sql`${t.status} in (${oneOf(ASSESSMENT_STATUSES)})`),
    check("assessments_finalized_chk", sql`${t.status} <> 'finalized' or ${t.finalizedAt} is not null`),
    index("assessments_episode_idx").on(t.organizationId, t.episodeId, t.assessedAt),
  ],
);

export const assessmentAmendments = pgTable(
  "assessment_amendments",
  {
    id: pk(),
    organizationId: uuid("organization_id").notNull(),
    assessmentId: uuid("assessment_id").notNull(),
    reason: text("reason").notNull(),
    amendedBy: uuid("amended_by").notNull(),
    amendedAt: tstz("amended_at").notNull().defaultNow(),
  },
  (t) => [
    unique("assessment_amendments_org_id_uq").on(t.organizationId, t.id),
    foreignKey({ name: "assessment_amendments_assessment_fk", columns: [t.organizationId, t.assessmentId], foreignColumns: [assessments.organizationId, assessments.id] }),
    check("assessment_amendments_reason_chk", sql`length(trim(${t.reason})) > 0`),
  ],
);

export const clinicalMeasurements = pgTable(
  "clinical_measurements",
  {
    id: pk(),
    organizationId: uuid("organization_id").notNull(),
    patientId: uuid("patient_id").notNull(),
    episodeId: uuid("episode_id").notNull(),
    assessmentId: uuid("assessment_id"),
    sessionId: uuid("session_id"),
    measureDefinitionId: uuid("measure_definition_id")
      .notNull()
      .references(() => clinicalMeasureDefinitions.id),
    valueNumeric: numeric("value_numeric", { mode: "number" }),
    valueCode: text("value_code"),
    unitCode: text("unit_code"),
    sideCode: text("side_code"),
    limbCode: text("limb_code"),
    contextCode: text("context_code"),
    methodCode: text("method_code"),
    measuredAt: tstz("measured_at").notNull(),
    measuredBy: uuid("measured_by").notNull(),
    supersededAt: tstz("superseded_at"),
    createdAt: tstz("created_at").notNull().defaultNow(),
  },
  (t) => [
    unique("clinical_measurements_org_id_uq").on(t.organizationId, t.id),
    foreignKey({ name: "clinical_measurements_episode_fk", columns: [t.organizationId, t.episodeId], foreignColumns: [rehabilitationEpisodes.organizationId, rehabilitationEpisodes.id] }),
    foreignKey({ name: "clinical_measurements_patient_fk", columns: [t.organizationId, t.patientId], foreignColumns: [patients.organizationId, patients.id] }),
    foreignKey({ name: "clinical_measurements_assessment_fk", columns: [t.organizationId, t.assessmentId], foreignColumns: [assessments.organizationId, assessments.id] }),
    foreignKey({ name: "clinical_measurements_session_fk", columns: [t.organizationId, t.sessionId], foreignColumns: [treatmentSessions.organizationId, treatmentSessions.id] }),
    check("clinical_measurements_source_chk", sql`num_nonnulls(${t.assessmentId}, ${t.sessionId}) = 1`),
    check("clinical_measurements_value_chk", sql`num_nonnulls(${t.valueNumeric}, ${t.valueCode}) >= 1`),
    check("clinical_measurements_unit_chk", sql`${t.valueNumeric} is null or ${t.unitCode} is not null`),
    check("clinical_measurements_limb_chk", sql`${t.limbCode} is null or ${t.limbCode} in (${oneOf(LIMB_CODES)})`),
    check("clinical_measurements_side_chk", sql`${t.sideCode} is null or ${t.sideCode} in (${oneOf(SIDE_CODES)})`),
    check("clinical_measurements_context_chk", sql`${t.contextCode} is null or ${t.contextCode} in (${oneOf(GAIT_CONTEXTS)})`),
    index("clinical_measurements_series_idx").on(t.organizationId, t.patientId, t.measureDefinitionId, t.measuredAt),
  ],
);

export const assessmentAnswers = pgTable(
  "assessment_answers",
  {
    id: pk(),
    organizationId: uuid("organization_id").notNull(),
    assessmentId: uuid("assessment_id").notNull(),
    fieldId: uuid("field_id")
      .notNull()
      .references(() => assessmentFields.id),
    /** '' for single fields; LF/RF/LH/RH or stance/walk/trot for repeated ones. */
    instanceKey: text("instance_key").notNull().default(""),
    clinicalMeasurementId: uuid("clinical_measurement_id"),
    valueNumeric: numeric("value_numeric", { mode: "number" }),
    valueText: text("value_text"),
    valueBoolean: boolean("value_boolean"),
    valueOptionCode: text("value_option_code"),
    valueDate: date("value_date", { mode: "string" }),
    valueJsonb: jsonb("value_jsonb"),
    missingReason: text("missing_reason"),
    amendmentId: uuid("amendment_id"),
    supersededAt: tstz("superseded_at"),
    createdAt: tstz("created_at").notNull().defaultNow(),
    createdBy: uuid("created_by"),
    updatedAt: tstz("updated_at").notNull().defaultNow(),
  },
  (t) => [
    foreignKey({ name: "assessment_answers_assessment_fk", columns: [t.organizationId, t.assessmentId], foreignColumns: [assessments.organizationId, assessments.id] }),
    foreignKey({
      name: "assessment_answers_measurement_fk",
      columns: [t.organizationId, t.clinicalMeasurementId],
      foreignColumns: [clinicalMeasurements.organizationId, clinicalMeasurements.id],
    }),
    foreignKey({
      name: "assessment_answers_amendment_fk",
      columns: [t.organizationId, t.amendmentId],
      foreignColumns: [assessmentAmendments.organizationId, assessmentAmendments.id],
    }),
    // Exactly one source of truth: a measurement, one typed value, or a reason for no value.
    check(
      "assessment_answers_one_value_chk",
      sql`num_nonnulls(${t.clinicalMeasurementId}, ${t.valueNumeric}, ${t.valueText}, ${t.valueBoolean}, ${t.valueOptionCode}, ${t.valueDate}, ${t.valueJsonb}, ${t.missingReason}) = 1`,
    ),
    check("assessment_answers_missing_chk", sql`${t.missingReason} is null or ${t.missingReason} in (${oneOf(MISSING_REASONS)})`),
    uniqueIndex("assessment_answers_current_uq")
      .on(t.assessmentId, t.fieldId, t.instanceKey)
      .where(sql`${t.supersededAt} is null`),
  ],
);

export const clinicalGoals = pgTable(
  "clinical_goals",
  {
    id: pk(),
    organizationId: uuid("organization_id").notNull(),
    episodeId: uuid("episode_id").notNull(),
    measureDefinitionId: uuid("measure_definition_id")
      .notNull()
      .references(() => clinicalMeasureDefinitions.id),
    sideCode: text("side_code"),
    limbCode: text("limb_code"),
    contextCode: text("context_code"),
    baselineValue: numeric("baseline_value", { mode: "number" }),
    targetValue: numeric("target_value", { mode: "number" }).notNull(),
    targetUnit: text("target_unit"),
    direction: text("direction").notNull(),
    dueDate: date("due_date", { mode: "string" }),
    status: text("status").notNull().default("open"),
    outcomeValue: numeric("outcome_value", { mode: "number" }),
    notes: text("notes"),
    ...tracking(),
  },
  (t) => [
    unique("clinical_goals_org_id_uq").on(t.organizationId, t.id),
    foreignKey({ name: "clinical_goals_episode_fk", columns: [t.organizationId, t.episodeId], foreignColumns: [rehabilitationEpisodes.organizationId, rehabilitationEpisodes.id] }),
    check("clinical_goals_status_chk", sql`${t.status} in (${oneOf(GOAL_STATUSES)})`),
    check("clinical_goals_direction_chk", sql`${t.direction} in (${oneOf(BETTERMENT_DIRECTIONS)})`),
    check("clinical_goals_limb_chk", sql`${t.limbCode} is null or ${t.limbCode} in (${oneOf(LIMB_CODES)})`),
    check("clinical_goals_side_chk", sql`${t.sideCode} is null or ${t.sideCode} in (${oneOf(SIDE_CODES)})`),
    check("clinical_goals_context_chk", sql`${t.contextCode} is null or ${t.contextCode} in (${oneOf(GAIT_CONTEXTS)})`),
    index("clinical_goals_episode_idx").on(t.organizationId, t.episodeId),
  ],
);

export const clinicalGoalRevisions = pgTable(
  "clinical_goal_revisions",
  {
    id: pk(),
    organizationId: uuid("organization_id").notNull(),
    goalId: uuid("goal_id").notNull(),
    reason: text("reason").notNull(),
    changes: jsonb("changes").$type<Record<string, { from: unknown; to: unknown }>>().notNull(),
    revisedBy: uuid("revised_by").notNull(),
    revisedAt: tstz("revised_at").notNull().defaultNow(),
  },
  (t) => [
    foreignKey({ name: "goal_revisions_goal_fk", columns: [t.organizationId, t.goalId], foreignColumns: [clinicalGoals.organizationId, clinicalGoals.id] }),
    check("goal_revisions_reason_chk", sql`length(trim(${t.reason})) > 0`),
  ],
);
