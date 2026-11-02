/**
 * The platform admin suspends or deletes any account; a member leaves a center (owner, 11 آبان ۱۴۰۵).
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { listAccounts, manageAccount } from "@/modules/accounts/service";
import { login, resolveSession } from "@/modules/auth/service";
import { listMyDocuments, uploadClinicianDocument } from "@/modules/files/service";
import { leaveOrganization, listMemberships, registerClinician, requestMembership } from "@/modules/memberships/service";
import { listNotifications } from "@/modules/notifications/service";
import { createPatient } from "@/modules/patients/service";
import { AppError } from "@/shared/errors/app-error";
import {
  addMember,
  approveClinician,
  closeMigrator,
  contextFor,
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

const pdf = () => new TextEncoder().encode("%PDF-1.4\n%test\n");

describe("suspending and deleting accounts", () => {
  it("suspend ends sign-in and open sessions; reactivate restores; only the platform admin, never on admins", async () => {
    const admin = (await createPlatformAdmin()).ctx;
    const other = await createPlatformAdmin();
    const { organizationId, adminUsername } = await createOrganization({ platformAdmin: admin });
    const orgAdmin = await contextFor(adminUsername);
    const member = await addMember(orgAdmin, organizationId, "clinician");
    const { token } = await login({ username: member.username, password: PASSWORD }, meta());

    expect(await codeOf(manageAccount(orgAdmin, member.userId, { action: "suspend", note: "x" }))).toBe("FORBIDDEN");
    expect(await codeOf(manageAccount(admin, member.userId, { action: "suspend" }))).toBe("VALIDATION_ERROR");
    expect(await codeOf(manageAccount(admin, admin.userId, { action: "suspend", note: "x" }))).toBe("FORBIDDEN");
    expect(await codeOf(manageAccount(admin, other.ctx.userId, { action: "suspend", note: "x" }))).toBe("FORBIDDEN");

    await manageAccount(admin, member.userId, { action: "suspend", note: "شکایت سرپرست" });
    expect(await resolveSession(token)).toBeNull();
    const refused = await login({ username: member.username, password: PASSWORD }, meta()).catch((e: AppError) => e);
    expect(refused).toBeInstanceOf(AppError);
    expect((refused as AppError).message).toContain("تعلیق");
    // A wrong password does not reveal the suspension.
    expect(await codeOf(login({ username: member.username, password: "wrong-password-1" }, meta()))).toBe("UNAUTHENTICATED");

    await manageAccount(admin, member.userId, { action: "reactivate" });
    const back = await contextFor(member.username);
    expect(await codeOf(createPatient(back, newPatientInput()))).toBe("OK");
  });

  it("delete needs a reason and a tick; frees the username, ends memberships and documents, names centers left without an admin", async () => {
    const admin = (await createPlatformAdmin()).ctx;
    const r = await registerClinician(
      {
        account: { username: "dr.gone", password: PASSWORD, fullName: "دکتر رفته", mobile: "09120000011", email: "gone@example.com" },
        profile: {},
        newCenter: { name: "مرکز تنها" },
      },
      meta(),
    );
    await approveClinician(r.userId);
    const ctx = await contextFor("dr.gone");
    await uploadClinicianDocument(ctx, { name: "degree.pdf", bytes: pdf() }, "degree");
    expect(await listMyDocuments(ctx)).toHaveLength(1);

    expect(await codeOf(manageAccount(admin, r.userId, { action: "delete", note: "درخواست خود شخص" }))).toBe("VALIDATION_ERROR");
    const result = await manageAccount(admin, r.userId, { action: "delete", note: "درخواست خود شخص", confirm: true });
    expect(result.centersWithoutAdmin).toEqual(["مرکز تنها"]);

    expect(await codeOf(login({ username: "dr.gone", password: PASSWORD }, meta()))).toBe("UNAUTHENTICATED");
    expect(await listMyDocuments(ctx)).toHaveLength(0);
    expect((await listAccounts(admin, { view: "users", q: "رفته" })).items).toHaveLength(0);
    expect(await codeOf(manageAccount(admin, r.userId, { action: "reactivate" }))).toBe("NOT_FOUND");

    // The same username, e-mail and mobile can sign up again.
    const again = await registerClinician(
      { account: { username: "dr.gone", password: PASSWORD, fullName: "دکتر برگشته", mobile: "09120000011", email: "gone@example.com" }, profile: {} },
      meta(),
    );
    expect(again.userId).not.toBe(r.userId);
  });
});

describe("leaving a center", () => {
  it("a member leaves: access ends, the admins are told, and a new request reopens the membership", async () => {
    const { organizationId, adminUsername } = await createOrganization();
    const orgAdmin = await contextFor(adminUsername);
    const member = await addMember(orgAdmin, organizationId, "clinician");

    await leaveOrganization(member.ctx, organizationId, { note: "پایان همکاری" });
    const after = await contextFor(member.username);
    expect(after.organizationId).toBeNull();
    expect(await codeOf(createPatient(after, newPatientInput()))).toBe("FORBIDDEN");
    const told = (await listNotifications(orgAdmin)).items.find((n) => n.kind === "membership_left");
    expect(told?.body).toContain("پایان همکاری");
    expect(await codeOf(leaveOrganization(member.ctx, organizationId))).toBe("NOT_FOUND");

    await requestMembership(after, organizationId);
    expect((await listMemberships(orgAdmin, "pending")).map((m) => m.userId)).toContain(member.userId);
    // A pending request can be withdrawn too.
    await leaveOrganization(after, organizationId);
    expect((await listMemberships(orgAdmin, "pending")).map((m) => m.userId)).not.toContain(member.userId);
  });

  it("the last active admin cannot leave; with a second admin they can", async () => {
    const { organizationId, adminUsername } = await createOrganization();
    const orgAdmin = await contextFor(adminUsername);
    expect(await codeOf(leaveOrganization(orgAdmin, organizationId))).toBe("BUSINESS_RULE");
    await addMember(orgAdmin, organizationId, "org_admin");
    expect(await codeOf(leaveOrganization(orgAdmin, organizationId))).toBe("OK");
  });
});
