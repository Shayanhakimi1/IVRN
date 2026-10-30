/**
 * Features held back for a later release (owner's decision, 8 آبان ۱۴۰۵): clinical evaluation —
 * assessments, treatment goals, progress tracking, and the assessment forms and measures catalog
 * that only serve them. While off, their pages and APIs answer «در به‌روزرسانی بعدی», the menu
 * shows them as coming, and their permissions are withdrawn; recorded data stays untouched.
 *
 * Turn on with FEATURE_CLINICAL_EVALUATION=on (server env; pages read it at build time, so rebuild).
 */
export function clinicalEvaluationEnabled(): boolean {
  return process.env.FEATURE_CLINICAL_EVALUATION === "on";
}

/** Permissions that only make sense with clinical evaluation. */
export const EVALUATION_PERMISSIONS = [
  "assessment.create",
  "assessment.finalize",
  "assessment.amend",
  "goal.manage",
  "template.manage",
  "template.publish",
] as const;

/** API prefixes of clinical evaluation (used by src/proxy.ts). */
export const EVALUATION_API_PATHS = [
  /^\/api\/v1\/assessments(\/|$)/,
  /^\/api\/v1\/episodes\/[^/]+\/(assessments|goals)(\/|$)/,
  /^\/api\/v1\/goals(\/|$)/,
  /^\/api\/v1\/form-templates(\/|$)/,
  /^\/api\/v1\/form-template-versions(\/|$)/,
  /^\/api\/v1\/measure-definitions(\/|$)/,
];

export const NEXT_RELEASE_TEXT = "این بخش در به‌روزرسانی بعدی پت فیزیو در دسترس خواهد بود.";
