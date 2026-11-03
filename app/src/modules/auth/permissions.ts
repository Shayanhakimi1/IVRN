import type { RoleCode } from "@/shared/db/schema/codes";

/**
 * Permissions are the unit of authorization; a role is only a named set of permissions
 * (requirements §4). Matrix: docs/p1/04-api-contract.md §4.2.
 */
export const PERMISSIONS = [
  "platform.org.approve",
  "platform.sms.manage",
  /** See every account and center, and approve therapists who sign up (owner, 11 آبان ۱۴۰۵). */
  "platform.account.review",
  /** Every center's training videos, and which centers may upload them. */
  "platform.exercise.manage",
  "org.manage",
  "member.manage",
  "owner.read",
  "owner.write",
  "patient.read",
  "patient.write",
  "episode.read",
  "episode.manage",
  /** «حذف پرونده و دوره درمان»: the admin, and members the admin allows (memberships.can_delete_records). */
  "record.delete",
  "assessment.create",
  "assessment.finalize",
  "assessment.amend",
  "session.schedule",
  /** Book or move appointments for any therapist; without it a therapist books only for themselves. */
  "session.schedule_others",
  "session.record",
  "session.finalize",
  "session.override_overlap",
  "goal.manage",
  "home_exercise.manage",
  /** «فیلم‌های آموزشی»: the center's training videos and photos for home exercises. */
  "exercise_library.manage",
  "file.upload",
  "file.read",
  "report.view",
  "report.export",
  "export.research",
  "template.manage",
  "template.publish",
  "audit.read",
  /** Create a referral for physiotherapy and follow its status (own referrals for referrers). */
  "referral.create",
  /** See the center's incoming referrals and decline them; accepting also needs episode.manage. */
  "referral.receive",
  /** Price list, fee-edit policy, voiding invoices. */
  "billing.manage",
  /** Issue an invoice link for an episode's services. */
  "billing.issue",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export const ROLE_PERMISSIONS: Record<RoleCode, readonly Permission[]> = {
  // The center admin can do everything a therapist does, and book for any therapist of the
  // center (owner's request, 1 آبان 1405).
  org_admin: [
    "org.manage",
    "member.manage",
    "owner.read",
    "owner.write",
    "patient.read",
    "patient.write",
    "episode.read",
    "episode.manage",
    "record.delete",
    "assessment.create",
    "assessment.finalize",
    "assessment.amend",
    "session.schedule",
    "session.schedule_others",
    "session.record",
    "session.finalize",
    "session.override_overlap",
    "goal.manage",
    "home_exercise.manage",
    "exercise_library.manage",
    "file.upload",
    "file.read",
    "report.view",
    "report.export",
    "export.research",
    "template.manage",
    "template.publish",
    "audit.read",
    "referral.create",
    "referral.receive",
    "billing.manage",
    "billing.issue",
  ],
  branch_manager: [
    "member.manage",
    "owner.read",
    "owner.write",
    "patient.read",
    "patient.write",
    "episode.read",
    "session.schedule",
    "session.schedule_others",
    "session.override_overlap",
    "file.upload",
    "file.read",
    "report.view",
    "report.export",
    "referral.receive",
    "billing.manage",
    "billing.issue",
  ],
  clinician: [
    "owner.read",
    "owner.write",
    "patient.read",
    "patient.write",
    "episode.read",
    "episode.manage",
    "assessment.create",
    "assessment.finalize",
    "assessment.amend",
    "session.schedule",
    "session.record",
    "session.finalize",
    "session.override_overlap",
    "goal.manage",
    "home_exercise.manage",
    "exercise_library.manage",
    "file.upload",
    "file.read",
    "report.view",
    "report.export",
    "referral.create",
    "referral.receive",
    "billing.issue",
  ],
  assistant: [
    "owner.read",
    "owner.write",
    "patient.read",
    "episode.read",
    "assessment.create",
    "session.schedule",
    "session.record",
    "home_exercise.manage",
    "file.upload",
    "file.read",
    "report.view",
  ],
  // Reception sees basic patient data only, no clinical details (requirements §4).
  reception: ["owner.read", "owner.write", "patient.read", "patient.write", "session.schedule", "session.schedule_others", "referral.receive", "billing.issue"],
  researcher: ["export.research"],
  // Surgery department / referring vet: creates referrals with imaging and sees only their own
  // referrals' status; no access to the center's patient records (decision D-23).
  referrer: ["referral.create"],
};

/** Platform administrators get technical permissions only — never clinical access. */
export const PLATFORM_ADMIN_PERMISSIONS: readonly Permission[] = ["platform.org.approve", "platform.sms.manage", "platform.account.review", "platform.exercise.manage"];

/**
 * A referring-only clinic (it does not offer physiotherapy, `acceptsReferrals = false`) only sends
 * referrals and follows them: no patient records, sessions, forms or prices, whatever the role.
 * Its admin keeps the center profile and its users (to add colleagues who refer).
 */
export const REFERRING_CENTER_PERMISSIONS: readonly Permission[] = ["referral.create", "org.manage", "member.manage"];

/** Permissions the center admin can grant to one member on top of the role. */
export const GRANTABLE_PERMISSIONS: readonly Permission[] = ["record.delete"];

export function permissionsFor(
  role: RoleCode | null,
  isPlatformAdmin: boolean,
  referringOnly = false,
  /** Permissions of features held back for a later release (src/shared/config/features.ts). */
  withheld: readonly Permission[] = [],
  /** Granted to this member on top of the role (GRANTABLE_PERMISSIONS only). */
  granted: readonly Permission[] = [],
): Set<Permission> {
  const extra = role ? granted.filter((p) => GRANTABLE_PERMISSIONS.includes(p)) : [];
  const own = [...(role ? ROLE_PERMISSIONS[role] : []), ...extra].filter((p) => !withheld.includes(p));
  const set = new Set<Permission>(referringOnly ? own.filter((p) => REFERRING_CENTER_PERMISSIONS.includes(p)) : own);
  if (isPlatformAdmin) for (const p of PLATFORM_ADMIN_PERMISSIONS) set.add(p);
  return set;
}

/**
 * «حذف پرونده و دوره درمان» beyond the admin: whatever the admin decided for this member, else
 * by default the mobile and non-resident therapists, who run their own cases (owner, 9 آبان ۱۴۰۵).
 */
export function deletesRecords(roleCode: RoleCode, decided: boolean | null, employmentTypeCode: string | null): boolean {
  if (decided !== null) return decided;
  return roleCode === "clinician" && (employmentTypeCode === "mobile" || employmentTypeCode === "non_resident");
}
