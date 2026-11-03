/**
 * A referring-only clinic sees its referrals only, whatever the role; reception may view the
 * referral inbox but not decide.
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { AuthContext } from "@/modules/auth/context";
import { can } from "@/modules/auth/context";
import { listEpisodes } from "@/modules/episodes/service";
import { registerClinician, requestMembership } from "@/modules/memberships/service";
import { getOrganizationDirectory, updateCurrentOrganization } from "@/modules/organizations/service";
import { searchPatients } from "@/modules/patients/service";
import { createReferral, declineReferral, listReferrals } from "@/modules/referrals/service";
import { AppError } from "@/shared/errors/app-error";
import { addMember, approveClinician, closeMigrator, contextFor, createOrganization, meta, PASSWORD, resetDb } from "../support/fixtures";

const err = async (p: Promise<unknown>) => (await p.then(() => null).catch((e) => e)) as AppError | null;

let centerId: string;
let centerAdmin: AuthContext;
let clinicAdmin: AuthContext;
let clinicAdminUser: string;

beforeEach(async () => {
  await resetDb();
  const center = await createOrganization({ name: "مرکز فیزیوتراپی" });
  centerId = center.organizationId;
  centerAdmin = await contextFor(center.adminUsername);
  const clinic = await createOrganization({ name: "کلینیک ارجاع‌دهنده" });
  clinicAdminUser = clinic.adminUsername;
  await updateCurrentOrganization(await contextFor(clinicAdminUser), { acceptsReferrals: false });
  clinicAdmin = await contextFor(clinicAdminUser); // permissions are read again on the next request
});
afterAll(closeMigrator);

describe("referring-only clinic", () => {
  it("is kept apart: therapists cannot pick it as their physiotherapy center", async () => {
    const clinicId = clinicAdmin.organizationId!;
    const directory = (await getOrganizationDirectory()).map((o) => o.id);
    expect(directory).toContain(centerId);
    expect(directory).not.toContain(clinicId);

    const signUp = (organizationId: string, username: string, mobile: string) =>
      registerClinician({ account: { username, password: PASSWORD, fullName: "درمانگر", mobile }, profile: {}, organizationId }, meta());
    expect((await err(signUp(clinicId, "dr.refer", "09120000021")))?.code).toBe("NOT_FOUND");

    const { userId } = await signUp(centerId, "dr.physio", "09120000022");
    await approveClinician(userId);
    expect((await err(requestMembership(await contextFor("dr.physio"), clinicId)))?.code).toBe("NOT_FOUND");
  });

  it("keeps referrals, profile and users; loses everything clinical", async () => {
    expect([...clinicAdmin.permissions].sort()).toEqual(["member.manage", "org.manage", "referral.create"]);
    expect((await err(searchPatients(clinicAdmin, {})))?.code).toBe("FORBIDDEN");
    expect((await err(listEpisodes(clinicAdmin, {})))?.code).toBe("FORBIDDEN");
    const r = await createReferral(clinicAdmin, {
      targetOrganizationId: centerId,
      patient: { name: "جکی", speciesCode: "dog", sexCode: "male" },
      owner: { fullName: "رضا کاظمی", mobile: "09121234500" },
      clinical: { diagnosisText: "پارگی رباط صلیبی" },
    });
    expect((await listReferrals(clinicAdmin, { box: "sent" })).map((x) => x.id)).toEqual([r.id]);

    // The physiotherapy center itself keeps its full permissions.
    expect(can(centerAdmin, "patient.read")).toBe(true);
  });

  it("reception sees the referral inbox but only a physiotherapist decides", async () => {
    const reception = (await addMember(centerAdmin, centerId, "reception")).ctx;
    const r = await createReferral(clinicAdmin, {
      targetOrganizationId: centerId,
      patient: { name: "لونا", speciesCode: "cat", sexCode: "female" },
      owner: { fullName: "مریم صادقی", mobile: "09121234501" },
      clinical: { diagnosisText: "شکستگی فمور" },
    });
    expect((await listReferrals(reception, { box: "inbox" })).map((x) => x.id)).toEqual([r.id]);
    expect((await err(declineReferral(reception, r.id, { reason: "ظرفیت تکمیل است" })))?.code).toBe("FORBIDDEN");
    await declineReferral(centerAdmin, r.id, { reason: "ظرفیت تکمیل است" });
  });
});
