/**
 * Stable code lists shared by the database CHECK constraints, validators and UI labels.
 * Persian labels live in the UI layer; only these codes are stored (requirements §7.2).
 */

export const ORGANIZATION_KINDS = ["clinic", "solo"] as const;
export const ORGANIZATION_STATUSES = ["active", "inactive"] as const;
export const APPROVAL_STATUSES = ["pending", "approved", "rejected", "suspended"] as const;
export const LICENSE_STATUSES = ["establishment", "partner", "technical_director", "none"] as const;
export const ACTIVITY_AREAS = ["pets", "large_animals", "wildlife", "other"] as const;

export const USER_STATUSES = ["active", "disabled"] as const;
export const DEGREE_CODES = [
  "vet_student",
  "specialty_resident",
  "dvm",
  "specialist",
  "associate",
  "bachelor",
  "master",
  "other",
] as const;
export const EMPLOYMENT_TYPES = ["resident", "non_resident", "mobile", "other"] as const;

export const ROLE_CODES = [
  "org_admin",
  "branch_manager",
  "clinician",
  "assistant",
  "reception",
  "researcher",
  /** Surgery department or an outside vet who refers patients for physiotherapy. */
  "referrer",
] as const;
export const MEMBERSHIP_STATUSES = ["pending", "active", "disabled"] as const;

export const SPECIES_CODES = ["dog", "cat", "other"] as const;
export const SEX_CODES = ["male", "female", "unknown"] as const;
export const NEUTER_STATUSES = ["intact", "neutered", "unknown"] as const;
export const BIRTH_DATE_PRECISIONS = ["exact", "estimated", "unknown"] as const;
export const OWNER_RELATIONS = ["owner", "guardian", "contact"] as const;

export const CLINICAL_TRACKS = ["neurology", "orthopedics", "weight_management", "combined"] as const;
/** The tracks a therapist can tick together (owner, 9 آبان ۱۴۰۵); more than one makes the primary track «combined». */
export const TRACK_CHOICES = ["neurology", "orthopedics", "weight_management"] as const;
export const EPISODE_STATUSES = ["active", "paused", "discharged"] as const;
export const REFERRAL_SOURCES = ["surgery_ward", "surgery_clinic", "internal_medicine", "other"] as const;
export const LIMB_CODES = ["LF", "RF", "LH", "RH"] as const;

export const AUDIT_OUTCOMES = ["success", "denied", "failure"] as const;

export type RoleCode = (typeof ROLE_CODES)[number];
export type SpeciesCode = (typeof SPECIES_CODES)[number];
export type ClinicalTrack = (typeof CLINICAL_TRACKS)[number];
export type EpisodeStatus = (typeof EPISODE_STATUSES)[number];

/** clinical_image: diagnostic imaging of a referral or episode, owned by the treating center. */
export const FILE_PURPOSES = ["clinician_document", "organization_logo", "clinical_image", "exercise_media"] as const;
export const DOCUMENT_KINDS = ["degree", "vet_license", "training_certificate", "other"] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

export const SESSION_STATUSES = ["scheduled", "completed", "cancelled", "no_show", "legacy_unknown"] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];
/** Provisional until clinically defined (open decision D-22). */
export const TOLERANCE_CODES = ["good", "moderate", "poor"] as const;
/** Legacy «ارزیابی پیشرفت»; not a validated scale (D-21). */
export const PROGRESS_RATINGS = ["excellent", "good", "stable", "poor"] as const;
/** Approved prototype «پاسخ کلی بیمار». */
export const SESSION_RESPONSES = ["good_tolerance", "immediate_improvement", "no_change", "worse", "stopped_intolerance"] as const;
/** Approved prototype «وضعیت پس از جلسه». */
export const POST_SESSION_STATUSES = ["stable", "expected_fatigue", "more_pain", "complication"] as const;
/** §6.5 «وضعیت عملکرد» before the session, compared with the last visit. */
export const FUNCTION_TRENDS = ["better", "same", "worse"] as const;
/** «عضو هدف» of the legacy Admission/MedServiceReg forms, same options and order; لگن and ستون مهره added by the owner (9 آبان ۱۴۰۵). */
export const TARGET_BODY_CODES = ["forelimbs_both", "hindlimbs_both", "RF", "LF", "RH", "LH", "pelvis", "spine", "weight_loss"] as const;
export type TargetBodyCode = (typeof TARGET_BODY_CODES)[number];
/** Kept for session_modalities.region_code: the legacy target codes. */
export const BODY_REGIONS = TARGET_BODY_CODES;
export const SIDE_CODES = ["left", "right", "bilateral"] as const;
export const EXERCISE_STATUSES = ["active", "stopped"] as const;

// ---------------------------------------------------------------------------
// P3: measures, form builder, assessments, goals (docs/p1/03-data-model.md §3.5–3.6)
// ---------------------------------------------------------------------------
export const MEASURE_DATA_TYPES = ["numeric", "ordinal", "code"] as const;
export const BETTERMENT_DIRECTIONS = ["higher", "lower", "target", "none"] as const;
export const DEFINITION_STATUSES = ["draft", "published", "retired"] as const;
/** Field types of the form builder (PAGE_SPEC «فرم‌ساز»). No free code is ever executed. */
export const FIELD_TYPES = [
  "number",
  "integer",
  "text",
  "boolean",
  "single_select",
  "multi_select",
  "date",
  "time",
  "measurement",
] as const;
export type FieldType = (typeof FIELD_TYPES)[number];
export const TEMPLATE_TRACKS = ["common", ...CLINICAL_TRACKS] as const;
export const TEMPLATE_STATUSES = ["active", "inactive"] as const;
export const VERSION_STATUSES = ["draft", "published"] as const;
export const ASSESSMENT_KINDS = ["initial", "progress", "discharge", "session_short"] as const;
export const ASSESSMENT_STATUSES = ["draft", "finalized"] as const;
/** Three kinds of "no value" that are never the same as zero (requirements §6, AC-04). */
export const MISSING_REASONS = ["not_assessed", "not_assessable", "not_available"] as const;
export type MissingReason = (typeof MISSING_REASONS)[number];
/** A field repeated per limb (LF/RF/LH/RH) or per gait context (legacy Stance/Walk/Trot). */
export const REPEAT_PER = ["none", "limb", "gait_context"] as const;
export const GAIT_CONTEXTS = ["stance", "walk", "trot"] as const;
export const GOAL_STATUSES = ["open", "achieved", "not_achieved", "cancelled"] as const;

// ---------------------------------------------------------------------------
// Referrals and diagnostic imaging
// ---------------------------------------------------------------------------
export const REFERRAL_STATUSES = ["submitted", "accepted", "declined", "cancelled"] as const;
export type ReferralStatus = (typeof REFERRAL_STATUSES)[number];
export const REFERRAL_FOLLOWUP_DAYS = [7, 14] as const;
export type ReferralFollowupDays = (typeof REFERRAL_FOLLOWUP_DAYS)[number];
/** «تصویربرداری تشخیصی»: radiograph, ultrasound, echocardiography, CT, MRI, other. */
export const IMAGING_KINDS = ["radiograph", "ultrasound", "echocardiography", "ct", "mri", "other"] as const;

// ---------------------------------------------------------------------------
// Billing (service prices and invoices)
// ---------------------------------------------------------------------------
export const INVOICE_STATUSES = ["issued", "void"] as const;

/** In-app notification kinds (labels and icons in the UI). */
export const NOTIFICATION_KINDS = [
  "referral_received",
  "referral_accepted",
  "referral_declined",
  "referral_cancelled",
  "membership_requested",
  "organization_registered",
  "organization_decided",
  "export_ready",
  "clinician_registered",
  "clinician_decided",
  "membership_left",
] as const;

/**
 * SMS kinds (one provider pattern each): the owner's appointment reminder the day before, a new
 * referral for the receiving center, the decision back to the referring side, and follow-up
 * reminders (7/14 days) for pending referrals.
 */
export const SMS_KINDS = ["appointment_reminder", "referral_received", "referral_accepted", "referral_declined", "referral_followup"] as const;
/** queued → sent | failed (after retries) | skipped (no pattern, turned off, or no provider). */
export const SMS_STATUSES = ["queued", "sent", "failed", "skipped"] as const;

/** Data exports (D-11): identifiable operational lists for the center, or the anonymized research set. */
export const EXPORT_KINDS = ["patients", "episodes", "sessions", "invoices", "research"] as const;
export const EXPORT_FORMATS = ["xlsx", "csv"] as const;
