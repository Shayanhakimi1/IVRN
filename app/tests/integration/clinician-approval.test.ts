/**
 * Therapists who sign up wait for the platform admin (owner, 11 آبان ۱۴۰۵), who also sees every
 * account and center: therapists, mobile therapists, physiotherapy and referring centers, all users.
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { countPendingClinicians, decideClinician, listAccounts } from "@/modules/accounts/service";
import { listAccountDocuments } from "@/modules/files/service";
import { createMemberAccount, decideMembership, registerClinician } from "@/modules/memberships/service";
import { listNotifications } from "@/modules/notifications/service";
import { createPatient } from "@/modules/patients/service";
import { AppError } from "@/shared/errors/app-error";
import { closeMigrator, contextFor, createOrganization, createPlatformAdmin, meta, newPatientInput, PASSWORD, resetDb } from "../support/fixtures";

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

const signUp = (username: string, mobile: string, profile: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
  registerClinician({ account: { username, password: PASSWORD, fullName: `درمانگر ${username}`, mobile }, profile, ...extra }, meta());

describe("therapist approval by the platform admin", () => {
  it("a new therapist waits; reject needs a reason; approve opens the center; suspend cuts the same session", async () => {
    const admin = (await createPlatformAdmin()).ctx;
    const { organizationId, adminUsername } = await createOrganization({ platformAdmin: admin });
    const orgAdmin = await contextFor(adminUsername);
    const { userId, membershipId } = await signUp("dr.new", "09120000001", { employmentTypeCode: "resident", vetCouncilNumber: "۱۲۳۴" }, { organizationId });
    await decideMembership(orgAdmin, membershipId!, { action: "approve", roleCode: "clinician" });

    // The platform admin is told and sees the therapist waiting.
    expect((await listNotifications(admin)).items.map((n) => n.kind)).toContain("clinician_registered");
    expect(await countPendingClinicians(admin)).toBe(1);
    const pending = await listAccounts(admin, { view: "pending" });
    expect(pending.kind).toBe("people");
    expect(pending.items.map((u) => u.id)).toEqual([userId]);

    // Until then the center's approval is not enough.
    const before = await contextFor("dr.new");
    expect(before.organizationId).toBeNull();
    expect(await codeOf(createPatient(before, newPatientInput()))).toBe("FORBIDDEN");

    // Only the platform admin decides, and a rejection needs a reason.
    expect(await codeOf(decideClinician(orgAdmin, userId, { decision: "approve" }))).toBe("FORBIDDEN");
    expect(await codeOf(listAccounts(orgAdmin))).toBe("FORBIDDEN");
    expect(await codeOf(listAccountDocuments(orgAdmin, [userId]))).toBe("FORBIDDEN");
    expect(await codeOf(decideClinician(admin, userId, { decision: "reject" }))).toBe("VALIDATION_ERROR");

    await decideClinician(admin, userId, { decision: "approve" });
    const live = await contextFor("dr.new");
    expect(live.organizationId).toBe(organizationId);
    expect(await codeOf(createPatient(live, newPatientInput()))).toBe("OK");
    expect((await listNotifications(live)).items.map((n) => n.kind)).toContain("clinician_decided");
    expect(await countPendingClinicians(admin)).toBe(0);

    await decideClinician(admin, userId, { decision: "suspend", note: "مدرک نامعتبر" });
    expect(await codeOf(createPatient(live, newPatientInput()))).toBe("OK"); // the old context object
    const again = await contextFor("dr.new");
    expect(again.organizationId).toBeNull();
    expect(await codeOf(createPatient(again, newPatientInput()))).toBe("FORBIDDEN");
  });

  it("accounts a center creates have no therapist sign-up and are not held", async () => {
    const admin = (await createPlatformAdmin()).ctx;
    const { organizationId, adminUsername } = await createOrganization({ platformAdmin: admin });
    const orgAdmin = await contextFor(adminUsername);
    const { userId } = await createMemberAccount(orgAdmin, { username: "reception.one", fullName: "پذیرش", mobile: "09120000009", roleCode: "reception" });
    const users = await listAccounts(admin, { view: "users", q: "reception.one" });
    expect(users.items).toHaveLength(1);
    expect(users.items[0]).toMatchObject({ id: userId, profile: null });
    expect(users.kind === "people" && users.items[0].memberships[0]).toMatchObject({ roleCode: "reception", status: "active" });
    expect(organizationId).toBeTruthy();
  });

  it("each view lists its own kind of account or center", async () => {
    const admin = (await createPlatformAdmin()).ctx;
    await createOrganization({ name: "مرکز فیزیوتراپی آزمون", platformAdmin: admin });
    await signUp("dr.mobile", "09120000002", { employmentTypeCode: "mobile" }, { newCenter: { name: "مرکز سیار آزمون" } });
    await signUp("dr.resident", "09120000003", { employmentTypeCode: "resident" });

    const ids = async (view: string) => (await listAccounts(admin, { view })).items.map((x) => ("username" in x ? x.username : x.name));
    expect(await ids("mobile")).toEqual(["dr.mobile"]);
    expect(await ids("clinicians")).toEqual(["dr.resident"]);
    expect(await ids("pending")).toEqual(expect.arrayContaining(["dr.mobile", "dr.resident"]));
    expect(await ids("centers")).toEqual(expect.arrayContaining(["مرکز فیزیوتراپی آزمون", "مرکز سیار آزمون"]));
    expect(await ids("referring")).toEqual([]);
    expect((await ids("users")).length).toBeGreaterThanOrEqual(4);

    const centers = await listAccounts(admin, { view: "centers", q: "سیار" });
    expect(centers.kind === "centers" && centers.items[0]).toMatchObject({ registeredByClinician: true, activeMembers: 1, adminName: "درمانگر dr.mobile" });
  });
});
