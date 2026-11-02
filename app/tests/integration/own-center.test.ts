/**
 * A mobile or independent therapist whose center is not in Pet Physio names it at sign-up or adds
 * it from the dashboard: it is usable at once with the therapist as its admin, and it stays their
 * own workspace (not in the directory, not joinable by others).
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { decideClinician } from "@/modules/accounts/service";
import { can } from "@/modules/auth/context";
import { registerClinician, requestMembership } from "@/modules/memberships/service";
import { addOwnCenter, getOrganizationDirectory, listOrganizationsForReview, OWN_CENTER_LIMIT } from "@/modules/organizations/service";
import { createPatient } from "@/modules/patients/service";
import { AppError } from "@/shared/errors/app-error";
import { addMember, closeMigrator, contextFor, createOrganization, createPlatformAdmin, meta, newPatientInput, PASSWORD, resetDb } from "../support/fixtures";

beforeEach(resetDb);
afterAll(closeMigrator);

const codeOf = async (p: Promise<unknown>) => {
  try {
    await p;
    return "OK";
  } catch (e) {
    return e instanceof AppError ? e.code : String(e);
  }
};

const account = (username: string, mobile: string) => ({ username, password: PASSWORD, fullName: "دکتر سیار", mobile });

describe("a center the therapist registers", () => {
  it("at sign-up: usable once the platform admin approves the therapist, who is its admin; not offered to others", async () => {
    const { platformAdmin } = { platformAdmin: (await createPlatformAdmin()).ctx };
    const r = await registerClinician(
      { account: account("dr.mobile", "09121112233"), profile: { employmentTypeCode: "mobile" }, newCenter: { name: "کلینیک دامپزشکی نمونه", city: "کرج" } },
      meta(),
    );
    expect(r.ownOrganizationId).toBeTruthy();
    expect(r.membershipId).toBeNull();

    const waiting = await contextFor("dr.mobile");
    expect(waiting.organizationId).toBeNull();
    expect(await codeOf(createPatient(waiting, newPatientInput()))).toBe("FORBIDDEN");
    await decideClinician(platformAdmin, r.userId, { decision: "approve" });

    const ctx = await contextFor("dr.mobile");
    expect(ctx.organizationId).toBe(r.ownOrganizationId);
    expect(ctx.roleCode).toBe("org_admin");
    for (const p of ["patient.write", "episode.manage", "session.finalize", "member.manage", "billing.manage", "record.delete"] as const)
      expect(can(ctx, p)).toBe(true);
    expect((await createPatient(ctx, newPatientInput())).id).toBeTruthy();

    // Not in the public directory, and nobody else can ask to join it.
    expect((await getOrganizationDirectory()).map((o) => o.id)).not.toContain(r.ownOrganizationId);
    const other = await createOrganization();
    const colleague = (await addMember(await contextFor(other.adminUsername), other.organizationId, "clinician")).ctx;
    expect(await codeOf(requestMembership(colleague, r.ownOrganizationId!))).toBe("NOT_FOUND");

    // The platform admin sees it among the approved centers, marked.
    const approved = await listOrganizationsForReview(platformAdmin, "approved");
    expect(approved.items.find((o) => o.id === r.ownOrganizationId)).toMatchObject({ registeredByClinician: true, name: "کلینیک دامپزشکی نمونه" });
  });

  it("either a registered center or a new one, not both", async () => {
    const { organizationId } = await createOrganization();
    expect(
      await codeOf(registerClinician({ account: account("dr.both", "09121112234"), profile: {}, organizationId, newCenter: { name: "مرکز دیگر" } }, meta())),
    ).toBe("VALIDATION_ERROR");
  });

  it("from the dashboard: only registered therapists, at most a few", async () => {
    const { organizationId, adminUsername } = await createOrganization();
    const orgAdmin = await contextFor(adminUsername);
    const member = await addMember(orgAdmin, organizationId, "clinician");

    const { organizationId: own } = await addOwnCenter(member.ctx, { name: "مطب شخصی" });
    expect(own).toBeTruthy();

    // A center admin who signed up through «ثبت مرکز درمانی» has no clinician profile.
    expect(await codeOf(addOwnCenter(orgAdmin, { name: "x مرکز" }))).toBe("FORBIDDEN");
    expect(await codeOf(addOwnCenter((await createPlatformAdmin()).ctx, { name: "x مرکز" }))).toBe("FORBIDDEN");
    expect(await codeOf(addOwnCenter(member.ctx, { name: "" }))).toBe("VALIDATION_ERROR");

    for (let i = 1; i < OWN_CENTER_LIMIT; i++) await addOwnCenter(member.ctx, { name: `مرکز ${i}` });
    expect(await codeOf(addOwnCenter(member.ctx, { name: "یکی بیشتر" }))).toBe("VALIDATION_ERROR");
  });
});
