import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  jsonb,
  pgTable,
  primaryKey,
  text,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import {
  ACTIVITY_AREAS,
  APPROVAL_STATUSES,
  DEGREE_CODES,
  EMPLOYMENT_TYPES,
  LICENSE_STATUSES,
  MEMBERSHIP_STATUSES,
  ORGANIZATION_KINDS,
  ORGANIZATION_STATUSES,
  ROLE_CODES,
  USER_STATUSES,
} from "./codes";
import { citext, oneOf, pk, tracking, tstz } from "./columns";

// ---------------------------------------------------------------------------
// Organizations & facilities (requirements §8.1; legacy TreatmentCenter)
// ---------------------------------------------------------------------------

export const organizations = pgTable(
  "organizations",
  {
    id: pk(),
    kind: text("kind").notNull().default("clinic"),
    name: text("name").notNull(),
    status: text("status").notNull().default("active"),
    approvalStatus: text("approval_status").notNull().default("pending"),
    approvalNote: text("approval_note"),
    approvedAt: tstz("approved_at"),
    approvedBy: uuid("approved_by"),
    timezone: text("timezone").notNull().default("Asia/Tehran"),
    province: text("province"),
    city: text("city"),
    address: text("address"),
    phone: text("phone"),
    website: text("website"),
    socialUrl: text("social_url"),
    founderName: text("founder_name"),
    foundedOn: date("founded_on", { mode: "string" }),
    licenseStatus: text("license_status"),
    activityAreas: text("activity_areas")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    publicMessage: text("public_message"),
    /** Offers physiotherapy and appears as a referral destination. Referring-only clinics: false. */
    acceptsReferrals: boolean("accepts_referrals").notNull().default(true),
    /** The platform admin decides which centers may upload training videos and photos (owner, 12 آبان ۱۴۰۵). */
    exerciseUploadAllowed: boolean("exercise_upload_allowed").notNull().default(true),
    settings: jsonb("settings")
      .$type<{
        slotMinutes?: number;
        therapistCanEditFees?: boolean;
        reassessmentIntervalDays?: number;
        smsReminders?: boolean;
        smsReferrals?: boolean;
        smsReferralFollowup?: boolean;
        smsReferralFollowupRepeatDays?: number;
        smsReferralFollowupMaxCount?: number;
        smsReferralFollowupTherapistIds?: string[];
        registeredByClinician?: boolean;
      }>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    ...tracking(),
  },
  (t) => [
    check("organizations_kind_chk", sql`${t.kind} in (${oneOf(ORGANIZATION_KINDS)})`),
    check("organizations_status_chk", sql`${t.status} in (${oneOf(ORGANIZATION_STATUSES)})`),
    check("organizations_approval_chk", sql`${t.approvalStatus} in (${oneOf(APPROVAL_STATUSES)})`),
    check(
      "organizations_license_chk",
      sql`${t.licenseStatus} is null or ${t.licenseStatus} in (${oneOf(LICENSE_STATUSES)})`,
    ),
    check(
      "organizations_areas_chk",
      sql`${t.activityAreas} <@ array[${oneOf(ACTIVITY_AREAS)}]::text[]`,
    ),
    index("organizations_approval_idx").on(t.approvalStatus),
  ],
);

export const facilities = pgTable(
  "facilities",
  {
    id: pk(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    code: text("code").notNull(),
    name: text("name").notNull(),
    status: text("status").notNull().default("active"),
    city: text("city"),
    address: text("address"),
    phone: text("phone"),
    ...tracking(),
  },
  (t) => [
    unique("facilities_org_id_uq").on(t.organizationId, t.id),
    unique("facilities_org_code_uq").on(t.organizationId, t.code),
    check("facilities_status_chk", sql`${t.status} in ('active','inactive')`),
  ],
);

/** Per-organization counters (e.g. sequential local patient codes). */
export const organizationCounters = pgTable(
  "organization_counters",
  {
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    counterKey: text("counter_key").notNull(),
    value: bigint("value", { mode: "number" }).notNull().default(0),
  },
  (t) => [primaryKey({ name: "organization_counters_pk", columns: [t.organizationId, t.counterKey] })],
);

// ---------------------------------------------------------------------------
// Users, clinician profiles & memberships (requirements §4, §8.1)
// ---------------------------------------------------------------------------

export const users = pgTable(
  "users",
  {
    id: pk(),
    username: citext("username").notNull().unique("users_username_uq"),
    email: citext("email").unique("users_email_uq"),
    mobile: text("mobile"),
    fullName: text("full_name").notNull(),
    /** argon2id hash; NULL for migrated users until they reset their password. */
    passwordHash: text("password_hash"),
    mustResetPassword: boolean("must_reset_password").notNull().default(false),
    status: text("status").notNull().default("active"),
    /** Technical platform administration only; grants NO clinical access (requirements §4). */
    isPlatformAdmin: boolean("is_platform_admin").notNull().default(false),
    lastLoginAt: tstz("last_login_at"),
    /**
     * Removed by the platform admin: the person can no longer sign in and the username is freed;
     * the row stays so the records they wrote keep their author.
     */
    deletedAt: tstz("deleted_at"),
    deletedBy: uuid("deleted_by"),
    ...tracking(),
  },
  (t) => [check("users_status_chk", sql`${t.status} in (${oneOf(USER_STATUSES)})`)],
);

export const clinicianProfiles = pgTable(
  "clinician_profiles",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id),
    nationalId: text("national_id"),
    vetCouncilNumber: text("vet_council_number"),
    birthDate: date("birth_date", { mode: "string" }),
    degreeCode: text("degree_code"),
    employmentTypeCode: text("employment_type_code"),
    workMobile: text("work_mobile"),
    experienceText: text("experience_text"),
    activityAreas: text("activity_areas")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    trainingCourses: text("training_courses"),
    onboardingStep: text("onboarding_step"),
    /**
     * A therapist who signs up works only after the platform admin approves the account
     * (owner, 11 آبان ۱۴۰۵); until then none of their memberships give access.
     */
    approvalStatus: text("approval_status").notNull().default("pending"),
    approvalNote: text("approval_note"),
    approvedAt: tstz("approved_at"),
    approvedBy: uuid("approved_by"),
    ...tracking(),
  },
  (t) => [
    check("clinician_profiles_approval_chk", sql`${t.approvalStatus} in (${oneOf(APPROVAL_STATUSES)})`),
    index("clinician_profiles_approval_idx").on(t.approvalStatus),
    check(
      "clinician_profiles_degree_chk",
      sql`${t.degreeCode} is null or ${t.degreeCode} in (${oneOf(DEGREE_CODES)})`,
    ),
    check(
      "clinician_profiles_employment_chk",
      sql`${t.employmentTypeCode} is null or ${t.employmentTypeCode} in (${oneOf(EMPLOYMENT_TYPES)})`,
    ),
    check(
      "clinician_profiles_areas_chk",
      sql`${t.activityAreas} <@ array[${oneOf(ACTIVITY_AREAS)}]::text[]`,
    ),
  ],
);

export const memberships = pgTable(
  "memberships",
  {
    id: pk(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    roleCode: text("role_code").notNull(),
    status: text("status").notNull().default("pending"),
    requestedAt: tstz("requested_at").notNull().defaultNow(),
    decidedAt: tstz("decided_at"),
    decidedBy: uuid("decided_by"),
    /**
     * «حذف پرونده و دوره درمان» granted (true) or withheld (false) by the center admin; null keeps
     * the default: mobile and non-resident therapists, who work on their own, have it.
     */
    canDeleteRecords: boolean("can_delete_records"),
    ...tracking(),
  },
  (t) => [
    unique("memberships_org_id_uq").on(t.organizationId, t.id),
    unique("memberships_org_user_uq").on(t.organizationId, t.userId),
    check("memberships_role_chk", sql`${t.roleCode} in (${oneOf(ROLE_CODES)})`),
    check("memberships_status_chk", sql`${t.status} in (${oneOf(MEMBERSHIP_STATUSES)})`),
    index("memberships_user_active_idx").on(t.userId).where(sql`${t.status} = 'active'`),
  ],
);

/** No rows for a membership = access to every facility of the organization (decision D-09). */
export const membershipFacilities = pgTable(
  "membership_facilities",
  {
    organizationId: uuid("organization_id").notNull(),
    membershipId: uuid("membership_id").notNull(),
    facilityId: uuid("facility_id").notNull(),
  },
  (t) => [
    primaryKey({ name: "membership_facilities_pk", columns: [t.membershipId, t.facilityId] }),
    foreignKey({
      name: "membership_facilities_membership_fk",
      columns: [t.organizationId, t.membershipId],
      foreignColumns: [memberships.organizationId, memberships.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "membership_facilities_facility_fk",
      columns: [t.organizationId, t.facilityId],
      foreignColumns: [facilities.organizationId, facilities.id],
    }),
  ],
);

// ---------------------------------------------------------------------------
// Authentication (docs/p1/02-architecture.md §2.3)
// ---------------------------------------------------------------------------

export const authSessions = pgTable(
  "auth_sessions",
  {
    id: pk(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    /** SHA-256 (hex) of the session token; the raw token only lives in the cookie. */
    tokenHash: text("token_hash").notNull().unique("auth_sessions_token_hash_uq"),
    activeOrganizationId: uuid("active_organization_id").references(() => organizations.id),
    createdAt: tstz("created_at").notNull().defaultNow(),
    lastSeenAt: tstz("last_seen_at").notNull().defaultNow(),
    expiresAt: tstz("expires_at").notNull(),
    revokedAt: tstz("revoked_at"),
    ip: text("ip"),
    userAgent: text("user_agent"),
  },
  (t) => [index("auth_sessions_user_live_idx").on(t.userId).where(sql`${t.revokedAt} is null`)],
);

export const passwordResetTokens = pgTable("password_reset_tokens", {
  id: pk(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id),
  tokenHash: text("token_hash").notNull().unique("password_reset_tokens_hash_uq"),
  expiresAt: tstz("expires_at").notNull(),
  usedAt: tstz("used_at"),
  createdAt: tstz("created_at").notNull().defaultNow(),
});

export const loginAttempts = pgTable(
  "login_attempts",
  {
    id: pk(),
    keyType: text("key_type").notNull(),
    keyValue: text("key_value").notNull(),
    success: boolean("success").notNull(),
    attemptedAt: tstz("attempted_at").notNull().defaultNow(),
  },
  (t) => [
    check("login_attempts_key_type_chk", sql`${t.keyType} in ('username','ip')`),
    index("login_attempts_lookup_idx").on(t.keyType, t.keyValue, t.attemptedAt),
  ],
);
