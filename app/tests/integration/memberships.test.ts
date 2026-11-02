import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { login } from "@/modules/auth/service";
import { decideMembership, listMemberships, registerClinician, requestMembership } from "@/modules/memberships/service";
import { decideOrganization, getOrganizationDirectory, listOrganizationsForReview } from "@/modules/organizations/service";
import { createPatient } from "@/modules/patients/service";
import { AppError } from "@/shared/errors/app-error";
import {
  addMember,
  approveClinician,
  closeMigrator,
  contextFor,
  contextFromToken,
  createOrganization,
  createPlatformAdmin,
  meta,
  newPatientInput,
  PASSWORD,
  resetDb,
} from "../support/fixtures";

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

describe("organization registration (legacy SingUp → TreatmentCenter → FinalReg)", () => {
  it("is reviewed by the platform admin and appears in the directory only when approved", async () => {
    const platform = await createPlatformAdmin();
    const { organizationId } = await createOrganization({ name: "مرکز نمونه", approve: false });

    const pending = await listOrganizationsForReview(platform.ctx, "pending");
    expect(pending.items.map((o) => o.id)).toContain(organizationId);
    expect((await getOrganizationDirectory()).map((o) => o.id)).not.toContain(organizationId);

    await decideOrganization(platform.ctx, organizationId, { decision: "approve" });
    expect((await getOrganizationDirectory()).map((o) => o.id)).toContain(organizationId);

    // The approved list is paged (20) and searchable by name or city.
    for (let i = 0; i < 21; i++) await createOrganization({ name: `کلینیک صفحه ${i}` });
    const first = await listOrganizationsForReview(platform.ctx, "approved");
    expect(first.items).toHaveLength(20);
    expect(first.pages).toBeGreaterThanOrEqual(2);
    expect((await listOrganizationsForReview(platform.ctx, "approved", { page: 2 })).items.length).toBeGreaterThanOrEqual(1);
    const found = await listOrganizationsForReview(platform.ctx, "approved", { q: "مرکز نمونه" });
    expect(found.items.map((o) => o.id)).toEqual([organizationId]);
  });

  it("requires a reason to reject", async () => {
    const platform = await createPlatformAdmin();
    const { organizationId } = await createOrganization({ approve: false });
    expect(await codeOf(decideOrganization(platform.ctx, organizationId, { decision: "reject" }))).toBe("VALIDATION_ERROR");
  });

  it("only platform admins can review organizations", async () => {
    const { adminUsername } = await createOrganization();
    const orgAdmin = await contextFor(adminUsername);
    expect(await codeOf(listOrganizationsForReview(orgAdmin))).toBe("FORBIDDEN");
  });

  it("rejects a duplicate username", async () => {
    const { adminUsername } = await createOrganization();
    const dup = await registerClinician(
      { account: { username: adminUsername, password: PASSWORD, fullName: "x", mobile: "09120000000" }, profile: {} },
      meta(),
    ).catch((e) => e);
    expect(dup.code).toBe("CONFLICT");
    expect(dup.details.reason).toBe("USERNAME_TAKEN");
  });
});

describe("clinician membership (legacy TreatmentPhysiotherapist → RegConfirm)", () => {
  it("pending → approved by the center admin → disabled cuts access immediately", async () => {
    const { organizationId, adminUsername } = await createOrganization();
    const orgAdmin = await contextFor(adminUsername);

    const { membershipId, userId: userIdOf } = await registerClinician(
      {
        account: { username: "dr.rahimi", password: PASSWORD, fullName: "دکتر رحیمی", mobile: "۰۹۱۲۳۴۵۶۷۸۹" },
        profile: { degreeCode: "dvm", activityAreas: ["pets"], nationalId: "۰۰۱۲۳۴۵۶۷۸" },
        organizationId,
      },
      meta(),
    );
    const { token } = await login({ username: "dr.rahimi", password: PASSWORD }, meta());
    const before = await contextFromToken(token);
    expect(before.organizationId).toBeNull();
    expect(await codeOf(createPatient(before, newPatientInput()))).toBe("FORBIDDEN");

    expect((await listMemberships(orgAdmin, "pending")).map((m) => m.id)).toContain(membershipId);
    await decideMembership(orgAdmin, membershipId!, { action: "approve", roleCode: "clinician" });

    // The center said yes, but the account still waits for the platform admin.
    const { token: waiting } = await login({ username: "dr.rahimi", password: PASSWORD }, meta());
    expect((await contextFromToken(waiting)).organizationId).toBeNull();
    await approveClinician(userIdOf);

    // A fresh login selects the now-usable organization.
    const { token: live } = await login({ username: "dr.rahimi", password: PASSWORD }, meta());
    const clinician = await contextFromToken(live);
    expect(clinician.roleCode).toBe("clinician");
    expect(await codeOf(createPatient(clinician, newPatientInput()))).toBe("OK");

    // Disabling the membership takes effect on the very same session (requirements §8.1).
    await decideMembership(orgAdmin, membershipId!, { action: "disable" });
    const after = await contextFromToken(live);
    expect(after.organizationId).toBeNull();
    expect(await codeOf(createPatient(after, newPatientInput()))).toBe("FORBIDDEN");
  });

  it("a user cannot change their own membership", async () => {
    const { adminUsername } = await createOrganization();
    const orgAdmin = await contextFor(adminUsername);
    expect(await codeOf(decideMembership(orgAdmin, orgAdmin.membershipId!, { action: "disable" }))).toBe("FORBIDDEN");
  });

  it("a branch manager cannot grant administrative roles", async () => {
    const { organizationId, adminUsername } = await createOrganization();
    const orgAdmin = await contextFor(adminUsername);
    const manager = await addMember(orgAdmin, organizationId, "branch_manager");
    const nurse = await addMember(orgAdmin, organizationId, "assistant");
    expect(await codeOf(decideMembership(manager.ctx, nurse.membershipId, { action: "update", roleCode: "org_admin" }))).toBe(
      "FORBIDDEN",
    );
    expect(await codeOf(decideMembership(manager.ctx, nurse.membershipId, { action: "update", roleCode: "reception" }))).toBe(
      "OK",
    );
  });

  it("cannot request membership twice or in an unapproved center", async () => {
    const { organizationId } = await createOrganization();
    const { organizationId: pendingOrg } = await createOrganization({ approve: false });
    await registerClinician(
      { account: { username: "solo.vet", password: PASSWORD, fullName: "درمانگر", mobile: "09121112233" }, profile: {} },
      meta(),
    );
    const ctx = await contextFor("solo.vet");
    expect(await codeOf(requestMembership(ctx, organizationId))).toBe("OK");
    const again = await requestMembership(ctx, organizationId).catch((e) => e);
    expect(again.details.reason).toBe("ALREADY_MEMBER");
    expect(await codeOf(requestMembership(ctx, pendingOrg))).toBe("NOT_FOUND");
  });
});
