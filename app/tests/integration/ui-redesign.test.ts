/**
 * Backend added with the rehab_ui_full_package redesign: the audit viewer, the combined
 * patient + guardian edit, and the episode track filter.
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { listAuditLogs } from "@/modules/audit/service";
import type { AuthContext } from "@/modules/auth/context";
import { createEpisode, listEpisodes } from "@/modules/episodes/service";
import { createPatient, getPatient, updatePatientRecord } from "@/modules/patients/service";
import { AppError } from "@/shared/errors/app-error";
import { addMember, closeMigrator, contextFor, createOrganization, newEpisodeInput, newPatientInput, resetDb } from "../support/fixtures";

const err = async (p: Promise<unknown>) => (await p.then(() => null).catch((e) => e)) as AppError | null;

let admin: AuthContext;
let clin: AuthContext;
let otherAdmin: AuthContext;

beforeEach(async () => {
  await resetDb();
  const org = await createOrganization();
  admin = await contextFor(org.adminUsername);
  clin = (await addMember(admin, org.organizationId, "clinician")).ctx;
  const other = await createOrganization();
  otherAdmin = await contextFor(other.adminUsername);
});
afterAll(closeMigrator);

describe("audit viewer", () => {
  it("lists the organization's events, newest first, with filters", async () => {
    const p = await createPatient(clin, newPatientInput());
    await getPatient(clin, p.id);
    const all = await listAuditLogs(admin, {});
    expect(all.items.map((r) => r.action)).toEqual(expect.arrayContaining(["patient.create", "patient.view"]));
    expect(all.items[0].action).toBe("patient.view"); // newest first

    const onlyPatient = await listAuditLogs(admin, { action: "patient." });
    expect(onlyPatient.items.every((r) => r.action.startsWith("patient."))).toBe(true);
    const exact = await listAuditLogs(admin, { action: "patient.create" });
    expect(exact.items).toHaveLength(1);
    expect(exact.items[0].actorName).toBeTruthy();
  });

  it("needs audit.read and never shows another organization's events", async () => {
    await createPatient(clin, newPatientInput());
    expect((await err(listAuditLogs(clin, {})))?.code).toBe("FORBIDDEN"); // clinicians lack audit.read
    const other = await listAuditLogs(otherAdmin, {});
    expect(other.items.some((r) => r.action === "patient.create")).toBe(false);
  });

  it("rejects free-form action filters", async () => {
    expect((await err(listAuditLogs(admin, { action: "x'; drop table" })))?.code).toBe("VALIDATION_ERROR");
  });
});

describe("patient edit (patient + primary guardian)", () => {
  it("saves both, and an emptied age stays unknown instead of becoming zero", async () => {
    const p = await createPatient(clin, newPatientInput());
    const before = await getPatient(clin, p.id);
    const owner = before.owners[0];
    await updatePatientRecord(clin, p.id, {
      patient: { name: "بادی", breed: "", estimatedAgeMonths: "" },
      ownerId: owner.id,
      owner: { fullName: "مهسا رحیمی", mobile: owner.mobile, phone: "", address: "" },
    });
    const after = await getPatient(clin, p.id);
    expect(after.name).toBe("بادی");
    expect(after.breed).toBeNull();
    expect(after.estimatedAgeMonths).toBeNull();
    expect(after.owners[0]).toMatchObject({ fullName: "مهسا رحیمی" });
  });

  it("validates both parts before writing anything", async () => {
    const p = await createPatient(clin, newPatientInput());
    const before = await getPatient(clin, p.id);
    const e = await err(
      updatePatientRecord(clin, p.id, { patient: { name: "نام تازه" }, ownerId: before.owners[0].id, owner: { mobile: "123" } }),
    );
    expect(e?.code).toBe("VALIDATION_ERROR");
    expect(JSON.stringify(e?.details)).toContain("owner.mobile");
    expect((await getPatient(clin, p.id)).name).toBe(before.name); // nothing half-saved
  });

  it("cannot edit a guardian who is not linked to this patient, or another organization's patient", async () => {
    const p1 = await createPatient(clin, newPatientInput());
    const p2 = await createPatient(clin, { ...newPatientInput(), patient: { name: "کوکو", speciesCode: "cat" }, confirmNew: true });
    const foreignOwner = (await getPatient(clin, p2.id)).owners[0];
    const e = await err(updatePatientRecord(clin, p1.id, { patient: {}, ownerId: foreignOwner.id, owner: { fullName: "دیگری" } }));
    expect(e?.code).toBe("NOT_FOUND");
    expect((await err(updatePatientRecord(otherAdmin, p1.id, { patient: { name: "نفوذ" } })))?.code).toMatch(/NOT_FOUND|FORBIDDEN/);
  });
});

describe("episode list filters", () => {
  it("filters by clinical track", async () => {
    const p = await createPatient(clin, newPatientInput());
    await createEpisode(clin, p.id, { ...newEpisodeInput(), primaryTrack: "neurology" });
    expect((await listEpisodes(clin, { track: "neurology" })).items).toHaveLength(1);
    expect((await listEpisodes(clin, { track: "orthopedics" })).items).toHaveLength(0);
  });
});
