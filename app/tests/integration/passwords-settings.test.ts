import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { login, resolveSession } from "@/modules/auth/service";
import { changePassword, createPasswordResetLink, describeResetLink, resetPasswordWithToken } from "@/modules/auth/passwords";
import { createFacility, getCurrentOrganization, listFacilities, updateCurrentOrganization, updateFacility } from "@/modules/organizations/service";
import { AppError } from "@/shared/errors/app-error";
import { addMember, closeMigrator, contextFor, createOrganization, createPlatformAdmin, meta, PASSWORD, resetDb } from "../support/fixtures";

beforeEach(resetDb);
afterAll(closeMigrator);

const err = async (p: Promise<unknown>) => (await p.then(() => null).catch((e) => e)) as AppError | null;
const tokenOf = (url: string) => url.split("/reset-password/")[1];
const NEW = "brand-new-password-9";

describe("change own password", () => {
  it("requires the current password and signs out other sessions only", async () => {
    const { adminUsername } = await createOrganization();
    const other = await login({ username: adminUsername, password: PASSWORD }, meta());
    const ctx = await contextFor(adminUsername);

    expect((await err(changePassword(ctx, { currentPassword: "wrong-one-123", newPassword: NEW, passwordRepeat: NEW })))?.details).toEqual([
      expect.objectContaining({ field: "currentPassword" }),
    ]);
    expect((await err(changePassword(ctx, { currentPassword: PASSWORD, newPassword: NEW, passwordRepeat: "x" })))?.code).toBe("VALIDATION_ERROR");

    await changePassword(ctx, { currentPassword: PASSWORD, newPassword: NEW, passwordRepeat: NEW });
    expect(await resolveSession(other.token)).toBeNull();
    expect(await resolveSession(undefined)).toBeNull();
    expect((await err(login({ username: adminUsername, password: PASSWORD }, meta())))?.code).toBe("UNAUTHENTICATED");
    await login({ username: adminUsername, password: NEW }, meta());
  });
});

describe("admin-issued reset links", () => {
  it("is single use, replaces older links and revokes the user's sessions", async () => {
    const { organizationId, adminUsername } = await createOrganization();
    const admin = await contextFor(adminUsername);
    const clin = await addMember(admin, organizationId, "clinician");
    const session = await login({ username: clin.username, password: PASSWORD }, meta());

    const first = await createPasswordResetLink(admin, clin.userId);
    const second = await createPasswordResetLink(admin, clin.userId);
    expect(await describeResetLink(tokenOf(first.url))).toBeNull(); // superseded
    expect((await describeResetLink(tokenOf(second.url)))?.username).toBe(clin.username);

    await resetPasswordWithToken(tokenOf(second.url), { newPassword: NEW, passwordRepeat: NEW }, meta());
    expect(await resolveSession(session.token)).toBeNull();
    await login({ username: clin.username, password: NEW }, meta());
    const reuse = await err(resetPasswordWithToken(tokenOf(second.url), { newPassword: NEW, passwordRepeat: NEW }, meta()));
    expect(reuse?.code).toBe("BUSINESS_RULE");
  });

  it("only within one's own center, never for oneself, and branch managers not for admins", async () => {
    const a = await createOrganization();
    const b = await createOrganization();
    const adminA = await contextFor(a.adminUsername);
    const adminB = await contextFor(b.adminUsername);
    const clinB = await addMember(adminB, b.organizationId, "clinician");
    const managerA = await addMember(adminA, a.organizationId, "branch_manager");
    const clinA = await addMember(adminA, a.organizationId, "clinician");

    expect((await err(createPasswordResetLink(adminA, clinB.userId)))?.code).toBe("NOT_FOUND");
    expect((await err(createPasswordResetLink(adminA, adminA.userId)))?.code).toBe("FORBIDDEN");
    expect((await err(createPasswordResetLink(managerA.ctx, a.adminUserId)))?.code).toBe("FORBIDDEN");
    expect(await err(createPasswordResetLink(managerA.ctx, clinA.userId))).toBeNull();
  });

  it("the platform admin can reset a center admin but not a clinician", async () => {
    const platform = await createPlatformAdmin();
    const org = await createOrganization({ platformAdmin: platform.ctx });
    const admin = await contextFor(org.adminUsername);
    const clin = await addMember(admin, org.organizationId, "clinician");
    expect(await err(createPasswordResetLink(platform.ctx, org.adminUserId))).toBeNull();
    expect((await err(createPasswordResetLink(platform.ctx, clin.userId)))?.code).toBe("NOT_FOUND");
  });
});

describe("center settings", () => {
  it("updates details, clears optional fields and requires an activity area", async () => {
    const { adminUsername } = await createOrganization();
    const admin = await contextFor(adminUsername);
    await updateCurrentOrganization(admin, { name: "نام تازه", website: "", activityAreas: ["pets", "wildlife"] });
    const org = await getCurrentOrganization(admin);
    expect(org.name).toBe("نام تازه");
    expect(org.website).toBeNull();
    expect(org.activityAreas).toEqual(["pets", "wildlife"]);
    const e = await err(updateCurrentOrganization(admin, { activityAreas: [] }));
    expect(e?.details).toEqual([expect.objectContaining({ field: "activityAreas" })]);
  });

  it("keeps at least one active facility", async () => {
    const { adminUsername } = await createOrganization();
    const admin = await contextFor(adminUsername);
    const [main] = await listFacilities(admin);
    expect((await err(updateFacility(admin, main.id, { status: "inactive" })))?.code).toBe("BUSINESS_RULE");
    const north = await createFacility(admin, { code: "north", name: "شعبه شمال" });
    await updateFacility(admin, main.id, { status: "inactive" });
    expect((await err(updateFacility(admin, north.id, { status: "inactive" })))?.code).toBe("BUSINESS_RULE");
  });

  it("a clinician cannot change center settings", async () => {
    const { organizationId, adminUsername } = await createOrganization();
    const clin = await addMember(await contextFor(adminUsername), organizationId, "clinician");
    expect((await err(updateCurrentOrganization(clin.ctx, { name: "x" })))?.code).toBe("FORBIDDEN");
    expect((await err(createFacility(clin.ctx, { code: "zz", name: "x" })))?.code).toBe("FORBIDDEN");
  });
});
