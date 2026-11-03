import { and, count, desc, eq, ilike, or, sql } from "drizzle-orm";
import { z } from "zod";
import { auditFromCtx, recordAudit } from "@/modules/audit/service";
import { membersWith, notify, platformAdmins } from "@/modules/notifications/service";
import { requireOrg, requirePermission, type AuthContext } from "@/modules/auth/context";
import { hashPassword, PASSWORD_MIN_LENGTH } from "@/modules/auth/password";
import { isUniqueViolation } from "@/shared/db/errors";
import { getDb, type Executor } from "@/shared/db/client";
import { clinicianProfiles, facilities, memberships, organizations, users } from "@/shared/db/schema";
import { ACTIVITY_AREAS, APPROVAL_STATUSES, LICENSE_STATUSES } from "@/shared/db/schema/codes";
import { AppError, errors } from "@/shared/errors/app-error";
import {
  faText,
  mobile,
  optionalEmail,
  optionalFaText,
  formBoolean,
  optionalIsoDate,
  parseInput,
  toLatinDigits,
  username,
} from "@/shared/validation/text";

// ---------------------------------------------------------------------------
// Validation (fields of the legacy TreatmentCenter form, docs/p1/01-legacy-logic.md §1.1)
// ---------------------------------------------------------------------------

const organizationFields = z.object({
  name: faText(200),
  province: faText(100),
  city: faText(100),
  address: faText(500),
  phone: faText(30),
  founderName: optionalFaText(200),
  foundedOn: optionalIsoDate(),
  website: optionalFaText(300),
  socialUrl: optionalFaText(300),
  licenseStatus: z.enum(LICENSE_STATUSES),
  activityAreas: z.array(z.enum(ACTIVITY_AREAS)).min(1, "حداقل یک زمینه فعالیت را انتخاب کنید."),
  publicMessage: optionalFaText(1000),
  /** Offers physiotherapy and receives referrals; a referring-only clinic says no (D-23). */
  acceptsReferrals: formBoolean().optional(),
});

export const accountFields = z.object({
  username: username(),
  password: z.string().min(PASSWORD_MIN_LENGTH, `رمز عبور باید حداقل ${PASSWORD_MIN_LENGTH} کاراکتر باشد.`).max(200),
  fullName: faText(200),
  mobile: mobile(),
  email: optionalEmail(),
});

export const registerOrganizationInput = z.object({
  organization: organizationFields,
  admin: accountFields,
});

export const updateOrganizationInput = organizationFields.partial();

// ---------------------------------------------------------------------------
// Registration & approval
// ---------------------------------------------------------------------------

/**
 * Public sign-up of a new center: pending organization + its first admin + default facility.
 * The organization gets no clinical access until a platform administrator approves it.
 */
export async function registerOrganization(
  raw: unknown,
  meta: { requestId: string; ip: string | null },
): Promise<{ organizationId: string; userId: string }> {
  const input = parseInput(registerOrganizationInput, raw);
  const passwordHash = await hashPassword(input.admin.password);
  try {
    return await getDb().transaction(async (tx) => {
      const [user] = await tx
        .insert(users)
        .values({
          username: input.admin.username,
          passwordHash,
          fullName: input.admin.fullName,
          mobile: input.admin.mobile,
          email: input.admin.email,
        })
        .returning({ id: users.id });
      const [org] = await tx
        .insert(organizations)
        .values({ ...input.organization, kind: "clinic", createdBy: user.id, updatedBy: user.id })
        .returning({ id: organizations.id });
      await tx.insert(facilities).values({
        organizationId: org.id,
        code: "main",
        name: "شعبه اصلی",
        city: input.organization.city,
        address: input.organization.address,
        phone: input.organization.phone,
        createdBy: user.id,
      });
      await tx.insert(memberships).values({
        organizationId: org.id,
        userId: user.id,
        roleCode: "org_admin",
        status: "active",
        decidedAt: new Date(),
        createdBy: user.id,
      });
      await recordAudit(tx, {
        action: "organization.register",
        actorUserId: user.id,
        organizationId: org.id,
        entityType: "organization",
        entityId: org.id,
        requestId: meta.requestId,
        ip: meta.ip,
      });
      await notify(tx, {
        userIds: await platformAdmins(tx),
        organizationId: org.id,
        kind: "organization_registered",
        title: `درخواست ثبت مرکز: ${input.organization.name}`,
        body: input.organization.acceptsReferrals === false ? "کلینیک یا بیمارستان ارجاع‌دهنده" : `${input.organization.city} · مرکز درمانی`,
        href: "/admin/organizations",
      });
      return { organizationId: org.id, userId: user.id };
    });
  } catch (e) {
    if (isUniqueViolation(e, "users_username_uq")) throw errors.conflict("USERNAME_TAKEN", "این نام کاربری قبلاً ثبت شده است.", { field: "admin.username" });
    if (isUniqueViolation(e, "users_email_uq")) throw errors.conflict("EMAIL_TAKEN", "این ایمیل قبلاً ثبت شده است.", { field: "admin.email" });
    throw e;
  }
}

// ---------------------------------------------------------------------------
// A center registered by a therapist (mobile or independent therapists)
// ---------------------------------------------------------------------------

/**
 * A mobile or independent therapist whose center is not in Pet Physio (and may never register)
 * names it and works in it right away: the center is approved on creation, the therapist is its
 * admin with every permission, and it gets a main facility. It stays the therapist's own
 * workspace: it is not listed for others to join nor offered as a referral destination. The
 * platform admin is told and can suspend it like any center.
 */
export const ownCenterInput = z.object({
  name: faText(200),
  city: optionalFaText(100),
});

/** At most this many own centers per therapist (guards against accidental repeats). */
export const OWN_CENTER_LIMIT = 5;

/** Not a center registered by a therapist for their own work (see ownCenterInput). */
export const notOwnCenter = sql`coalesce((${organizations.settings}->>'registeredByClinician')::boolean, false) = false`;

export async function createOwnCenter(
  tx: Executor,
  userId: string,
  raw: unknown,
  meta: { requestId: string; ip: string | null },
): Promise<{ organizationId: string }> {
  const input = parseInput(ownCenterInput, raw);
  const [{ n }] = await tx
    .select({ n: count() })
    .from(organizations)
    .where(and(eq(organizations.createdBy, userId), sql`(${organizations.settings}->>'registeredByClinician')::boolean`));
  if (n >= OWN_CENTER_LIMIT) {
    throw errors.validation([{ field: "newCenter.name", rule: "limit", message: `حداکثر ${OWN_CENTER_LIMIT.toLocaleString("fa-IR")} مرکز می‌توانید خودتان ثبت کنید.` }]);
  }
  const [who] = await tx.select({ fullName: users.fullName }).from(users).where(eq(users.id, userId));
  const now = new Date();
  const [org] = await tx
    .insert(organizations)
    .values({
      kind: "clinic",
      name: input.name,
      city: input.city,
      approvalStatus: "approved",
      approvedAt: now,
      settings: { registeredByClinician: true },
      createdBy: userId,
      updatedBy: userId,
    })
    .returning({ id: organizations.id });
  await tx.insert(facilities).values({ organizationId: org.id, code: "main", name: "شعبه اصلی", city: input.city, createdBy: userId });
  await tx.insert(memberships).values({ organizationId: org.id, userId, roleCode: "org_admin", status: "active", decidedAt: now, createdBy: userId });
  await recordAudit(tx, {
    action: "organization.register_own",
    actorUserId: userId,
    organizationId: org.id,
    entityType: "organization",
    entityId: org.id,
    requestId: meta.requestId,
    ip: meta.ip,
  });
  await notify(tx, {
    userIds: await platformAdmins(tx),
    organizationId: org.id,
    kind: "organization_registered",
    title: `مرکز ثبت‌شده توسط درمانگر: ${input.name}`,
    body: `${who?.fullName ?? ""}${input.city ? ` · ${input.city}` : ""}`,
    href: "/admin/organizations?status=approved",
  });
  return { organizationId: org.id };
}

/** May this user add their own center (a registered therapist, not the platform admin)? */
export async function canAddOwnCenter(ctx: AuthContext): Promise<boolean> {
  if (ctx.isPlatformAdmin) return false;
  const [profile] = await getDb().select({ userId: clinicianProfiles.userId }).from(clinicianProfiles).where(eq(clinicianProfiles.userId, ctx.userId));
  return Boolean(profile);
}

/** A signed-in therapist adds a center that is not in Pet Physio (dashboard «افزودن مرکز»). */
export async function addOwnCenter(ctx: AuthContext, raw: unknown) {
  if (ctx.isPlatformAdmin) throw errors.forbidden("مدیر سامانه مرکز ثبت نمی‌کند.");
  if (!(await canAddOwnCenter(ctx))) throw errors.forbidden("این امکان برای درمانگرانی است که با «ثبت درمانگر» ثبت‌نام کرده‌اند.");
  return getDb().transaction((tx) => createOwnCenter(tx, ctx.userId, raw, { requestId: ctx.requestId, ip: ctx.ip }));
}

export const REVIEW_PAGE_SIZE = 20;

/**
 * Centers by approval status for the platform admin, newest first, 20 per page, searchable by
 * center name, city, admin name or mobile (the approved list grows without bound).
 */
export async function listOrganizationsForReview(ctx: AuthContext, status: string = "pending", options: { q?: string; page?: number | string } = {}) {
  requirePermission(ctx, "platform.org.approve");
  const approval = z.enum(APPROVAL_STATUSES).catch("pending").parse(status);
  const page = z.coerce.number().int().min(1).max(10_000).catch(1).parse(options.page ?? 1);
  const q = typeof options.q === "string" ? toLatinDigits(options.q).trim().slice(0, 100) : "";
  const like = `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
  const where = and(
    eq(organizations.approvalStatus, approval),
    q
      ? or(ilike(organizations.name, like), ilike(organizations.city, like), ilike(users.fullName, like), ilike(users.mobile, like))
      : undefined,
  );
  const db = getDb();
  const adminJoin = and(eq(memberships.organizationId, organizations.id), eq(memberships.roleCode, "org_admin"));
  const [{ total }] = await db
    .select({ total: sql<number>`count(distinct ${organizations.id})::int` })
    .from(organizations)
    .leftJoin(memberships, adminJoin)
    .leftJoin(users, eq(users.id, memberships.userId))
    .where(where);
  const items = await db
    .select({
      id: organizations.id,
      name: organizations.name,
      province: organizations.province,
      city: organizations.city,
      phone: organizations.phone,
      licenseStatus: organizations.licenseStatus,
      activityAreas: organizations.activityAreas,
      acceptsReferrals: organizations.acceptsReferrals,
      registeredByClinician: sql<boolean>`coalesce((${organizations.settings}->>'registeredByClinician')::boolean, false)`,
      approvalStatus: organizations.approvalStatus,
      createdAt: organizations.createdAt,
      adminUserId: users.id,
      adminName: users.fullName,
      adminMobile: users.mobile,
    })
    .from(organizations)
    .leftJoin(memberships, adminJoin)
    .leftJoin(users, eq(users.id, memberships.userId))
    .where(where)
    .orderBy(desc(organizations.createdAt), desc(organizations.id))
    .limit(REVIEW_PAGE_SIZE)
    .offset((page - 1) * REVIEW_PAGE_SIZE);
  return { items, total, page, pages: Math.max(1, Math.ceil(total / REVIEW_PAGE_SIZE)), q };
}

export const decideOrganizationInput = z.object({
  decision: z.enum(["approve", "reject", "suspend"]),
  note: optionalFaText(1000),
});

export async function decideOrganization(ctx: AuthContext, organizationId: string, raw: unknown) {
  requirePermission(ctx, "platform.org.approve");
  const id = parseInput(z.uuid(), organizationId);
  const input = parseInput(decideOrganizationInput, raw);
  if (input.decision !== "approve" && !input.note) {
    throw errors.validation([{ field: "note", rule: "required" }], "برای رد یا تعلیق، دلیل را بنویسید.");
  }
  const approvalStatus = { approve: "approved", reject: "rejected", suspend: "suspended" }[input.decision];
  await getDb().transaction(async (tx) => {
    const updated = await tx
      .update(organizations)
      .set({
        approvalStatus,
        approvalNote: input.note,
        approvedAt: input.decision === "approve" ? new Date() : null,
        approvedBy: input.decision === "approve" ? ctx.userId : null,
        updatedAt: new Date(),
        updatedBy: ctx.userId,
      })
      .where(eq(organizations.id, id))
      .returning({ id: organizations.id });
    if (updated.length === 0) throw errors.notFound();
    await recordAudit(tx, {
      ...auditFromCtx(ctx),
      organizationId: id,
      action: `organization.${input.decision}`,
      entityType: "organization",
      entityId: id,
      reason: input.note ?? undefined,
    });
    const [org] = await tx.select({ name: organizations.name }).from(organizations).where(eq(organizations.id, id));
    await notify(tx, {
      userIds: await membersWith(tx, id, "org.manage"),
      organizationId: id,
      kind: "organization_decided",
      title: `مرکز «${org.name}» ${{ approve: "تأیید شد", reject: "رد شد", suspend: "تعلیق شد" }[input.decision]}`,
      body: input.note ?? (input.decision === "approve" ? "پذیرش بیمار، اعضا و ارجاع‌ها فعال شد." : null),
      href: "/dashboard",
    });
  });
}

/**
 * Public directory of approved physiotherapy centers, used by clinicians when requesting membership.
 * Referring-only centers (they send patients, they do not treat them) are kept apart: nobody joins
 * them as a therapist (owner, 12 آبان ۱۴۰۵).
 */
export async function getOrganizationDirectory() {
  return getDb()
    .select({ id: organizations.id, name: organizations.name, city: organizations.city })
    .from(organizations)
    .where(
      and(
        eq(organizations.approvalStatus, "approved"),
        eq(organizations.status, "active"),
        eq(organizations.kind, "clinic"),
        eq(organizations.acceptsReferrals, true),
        notOwnCenter,
      ),
    )
    .orderBy(organizations.name);
}

// ---------------------------------------------------------------------------
// Current organization & facilities
// ---------------------------------------------------------------------------

export async function getCurrentOrganization(ctx: AuthContext) {
  const c = requireOrg(ctx);
  const [org] = await getDb().select().from(organizations).where(eq(organizations.id, c.organizationId));
  if (!org) throw errors.notFound();
  return org;
}

export async function updateCurrentOrganization(ctx: AuthContext, raw: unknown) {
  const c = requireOrg(ctx, "org.manage");
  const patch = parseInput(updateOrganizationInput, raw);
  await getDb().transaction(async (tx) => {
    await tx
      .update(organizations)
      .set({ ...patch, updatedAt: new Date(), updatedBy: c.userId })
      .where(eq(organizations.id, c.organizationId));
    await recordAudit(tx, {
      ...auditFromCtx(c),
      action: "organization.update",
      entityType: "organization",
      entityId: c.organizationId,
      metadata: { fields: Object.keys(patch).join(",") },
    });
  });
}

export const facilityInput = z.object({
  code: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_-]{2,30}$/, "کد شعبه فقط حروف انگلیسی کوچک، عدد، _ و - است."),
  name: faText(200),
  city: optionalFaText(100),
  address: optionalFaText(500),
  phone: optionalFaText(30),
});

export async function listFacilities(ctx: AuthContext) {
  const c = requireOrg(ctx);
  return getDb()
    .select({
      id: facilities.id,
      code: facilities.code,
      name: facilities.name,
      status: facilities.status,
      city: facilities.city,
      address: facilities.address,
      phone: facilities.phone,
    })
    .from(facilities)
    .where(eq(facilities.organizationId, c.organizationId))
    .orderBy(facilities.name);
}

export async function createFacility(ctx: AuthContext, raw: unknown) {
  const c = requireOrg(ctx, "org.manage");
  const input = parseInput(facilityInput, raw);
  try {
    return await getDb().transaction(async (tx) => {
      const [row] = await tx
        .insert(facilities)
        .values({ ...input, organizationId: c.organizationId, createdBy: c.userId, updatedBy: c.userId })
        .returning({ id: facilities.id });
      await recordAudit(tx, { ...auditFromCtx(c), action: "facility.create", entityType: "facility", entityId: row.id });
      return row;
    });
  } catch (e) {
    if (isUniqueViolation(e, "facilities_org_code_uq")) throw errors.conflict("FACILITY_CODE_TAKEN", "این کد شعبه تکراری است.", { field: "code" });
    throw e;
  }
}

export async function updateFacility(ctx: AuthContext, facilityId: string, raw: unknown) {
  const c = requireOrg(ctx, "org.manage");
  const id = parseInput(z.uuid(), facilityId);
  const input = parseInput(
    facilityInput.omit({ code: true }).partial().extend({ status: z.enum(["active", "inactive"]).optional() }),
    raw,
  );
  await getDb().transaction(async (tx) => {
    const updated = await tx
      .update(facilities)
      .set({ ...input, updatedAt: new Date(), updatedBy: c.userId })
      .where(and(eq(facilities.id, id), eq(facilities.organizationId, c.organizationId)))
      .returning({ id: facilities.id });
    if (updated.length === 0) throw errors.notFound();
    // Episodes need an active facility, so the organization always keeps at least one.
    if (input.status === "inactive") {
      const [{ n }] = await tx
        .select({ n: count() })
        .from(facilities)
        .where(and(eq(facilities.organizationId, c.organizationId), eq(facilities.status, "active")));
      if (n === 0) {
        throw new AppError("BUSINESS_RULE", "حداقل یک شعبه باید فعال بماند.", { reason: "LAST_ACTIVE_FACILITY", field: "status" });
      }
    }
    await recordAudit(tx, { ...auditFromCtx(c), action: "facility.update", entityType: "facility", entityId: id });
  });
}

// ---------------------------------------------------------------------------
// Assessment policy («سیاست‌های ارزیابی»): when an active episode is due for reassessment
// ---------------------------------------------------------------------------

export const DEFAULT_REASSESSMENT_DAYS = 14;

export const assessmentPolicyInput = z.object({
  reassessmentIntervalDays: z.coerce
    .number({ error: "عدد معتبر نیست." })
    .int("عدد صحیح وارد کنید.")
    .min(3, "حداقل ۳ روز.")
    .max(180, "حداکثر ۱۸۰ روز."),
});

export async function getAssessmentPolicy(ctx: AuthContext) {
  const c = requireOrg(ctx);
  const [o] = await getDb().select({ settings: organizations.settings }).from(organizations).where(eq(organizations.id, c.organizationId));
  return { reassessmentIntervalDays: o?.settings?.reassessmentIntervalDays ?? DEFAULT_REASSESSMENT_DAYS };
}

export async function updateAssessmentPolicy(ctx: AuthContext, raw: unknown) {
  const c = requireOrg(ctx, "org.manage");
  const input = parseInput(assessmentPolicyInput, raw);
  await getDb().transaction(async (tx) => {
    await tx
      .update(organizations)
      .set({ settings: sql`${organizations.settings} || ${JSON.stringify(input)}::jsonb`, updatedAt: new Date(), updatedBy: c.userId })
      .where(eq(organizations.id, c.organizationId));
    await recordAudit(tx, { ...auditFromCtx(c), action: "organization.assessment_policy", entityType: "organization", entityId: c.organizationId, metadata: input });
  });
}
