/**
 * Cross-organization isolation (requirements §11.1, §14.2, AC-10): a user of center A must not
 * read, change or link data of center B — not through the services and not at the database level.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setActiveOrganization } from "@/modules/auth/service";
import type { AuthContext } from "@/modules/auth/context";
import { createEpisode, getEpisode, listEpisodes, updateEpisode } from "@/modules/episodes/service";
import { decideMembership } from "@/modules/memberships/service";
import { createPatient, getOwner, getPatient, searchPatients, updatePatient } from "@/modules/patients/service";
import { getPool } from "@/shared/db/client";
import { AppError } from "@/shared/errors/app-error";
import {
  addMember,
  closeMigrator,
  contextFor,
  createOrganization,
  createPlatformAdmin,
  migratorDb,
  newEpisodeInput,
  newPatientInput,
  resetDb,
} from "../support/fixtures";

const codeOf = async (p: Promise<unknown>) => {
  try {
    await p;
    return "OK";
  } catch (e) {
    return e instanceof AppError ? e.code : String(e);
  }
};

let a: { orgId: string; admin: AuthContext; clinician: AuthContext; reception: AuthContext };
let b: { orgId: string; admin: AuthContext; clinician: AuthContext; patientId: string; ownerId: string; episodeId: string; membershipId: string };

beforeAll(async () => {
  await resetDb();
  const platform = await createPlatformAdmin();
  const orgA = await createOrganization({ platformAdmin: platform.ctx });
  const orgB = await createOrganization({ platformAdmin: platform.ctx });
  const adminA = await contextFor(orgA.adminUsername);
  const adminB = await contextFor(orgB.adminUsername);
  const clinA = await addMember(adminA, orgA.organizationId, "clinician");
  const recA = await addMember(adminA, orgA.organizationId, "reception");
  const clinB = await addMember(adminB, orgB.organizationId, "clinician");

  const pB = await createPatient(clinB.ctx, newPatientInput());
  const patientB = await getPatient(clinB.ctx, pB.id);
  const epB = await createEpisode(clinB.ctx, pB.id, newEpisodeInput());

  a = { orgId: orgA.organizationId, admin: adminA, clinician: clinA.ctx, reception: recA.ctx };
  b = {
    orgId: orgB.organizationId,
    admin: adminB,
    clinician: clinB.ctx,
    patientId: pB.id,
    ownerId: patientB.owners[0].id,
    episodeId: epB.id,
    membershipId: clinB.membershipId,
  };
});
afterAll(closeMigrator);

describe("service layer: center A cannot reach center B", () => {
  it("cannot read B's patient, owner or episode (404, existence not disclosed)", async () => {
    expect(await codeOf(getPatient(a.clinician, b.patientId))).toBe("NOT_FOUND");
    expect(await codeOf(getOwner(a.clinician, b.ownerId))).toBe("NOT_FOUND");
    expect(await codeOf(getEpisode(a.clinician, b.episodeId))).toBe("NOT_FOUND");
    // Same response as for an id that does not exist at all.
    expect(await codeOf(getPatient(a.clinician, randomUUID()))).toBe("NOT_FOUND");
  });

  it("does not list B's records", async () => {
    const patients = await searchPatients(a.clinician, {});
    expect(patients.items.map((p) => p.id)).not.toContain(b.patientId);
    const episodes = await listEpisodes(a.clinician, { patientId: b.patientId });
    expect(episodes.items).toHaveLength(0);
  });

  it("cannot change B's records", async () => {
    expect(await codeOf(updatePatient(a.clinician, b.patientId, { name: "هک" }))).toBe("NOT_FOUND");
    expect(await codeOf(updateEpisode(a.clinician, b.episodeId, { notes: "x" }))).toBe("NOT_FOUND");
    expect(await codeOf(decideMembership(a.admin, b.membershipId, { action: "disable" }))).toBe("NOT_FOUND");
  });

  it("cannot attach new data to B's patient or link B's owner", async () => {
    expect(await codeOf(createEpisode(a.clinician, b.patientId, newEpisodeInput()))).toBe("NOT_FOUND");
    expect(
      await codeOf(createPatient(a.clinician, { patient: { name: "x", speciesCode: "cat" }, owners: [{ ownerId: b.ownerId }] })),
    ).toBe("NOT_FOUND");
  });

  it("cannot switch the session into B without a membership", async () => {
    expect(await codeOf(setActiveOrganization(a.clinician, b.orgId))).toBe("NOT_FOUND");
  });
});

describe("role permissions inside one center", () => {
  it("reception sees basic patient data but no clinical episodes", async () => {
    expect(await codeOf(searchPatients(a.reception, {}))).toBe("OK");
    expect(await codeOf(listEpisodes(a.reception, {}))).toBe("FORBIDDEN");
  });

  it("the org admin creates episodes in their own center only, naming a responsible clinician", async () => {
    // Since 1 آبان 1405 the center admin can do what a therapist does (owner's request).
    const p = await createPatient(a.clinician, newPatientInput());
    expect(await codeOf(createEpisode(a.admin, p.id, newEpisodeInput()))).toBe("VALIDATION_ERROR"); // no clinician chosen
    expect(await codeOf(createEpisode(b.admin, p.id, newEpisodeInput()))).toBe("NOT_FOUND"); // another center's patient
  });

  it("a platform admin has no clinical access by default", async () => {
    const platform = await createPlatformAdmin();
    expect(await codeOf(searchPatients(platform.ctx, {}))).toBe("FORBIDDEN");
    expect(await codeOf(getPatient(platform.ctx, b.patientId))).toBe("FORBIDDEN");
  });
});

describe("database layer", () => {
  it("composite foreign keys reject a cross-organization episode even with a raw insert", async () => {
    const facility = await migratorDb().query(`select id from facilities where organization_id = $1 limit 1`, [a.orgId]);
    // Connect as the application role (app_rw), bypassing the service layer entirely.
    const err = await getPool()
      .query(
        `insert into rehabilitation_episodes (organization_id, patient_id, facility_id, primary_track, diagnosis_text, start_date)
         values ($1, $2, $3, 'orthopedics', 'x', '2026-10-01')`,
        [a.orgId, b.patientId, facility.rows[0].id],
      )
      .catch((e) => e);
    expect(err.code).toBe("23503"); // foreign_key_violation
  });

  it("the application role cannot alter or delete the audit trail", async () => {
    const upd = await getPool().query(`update audit_logs set action = 'tampered'`).catch((e) => e);
    const del = await getPool().query(`delete from audit_logs`).catch((e) => e);
    expect(upd.code).toBe("42501"); // insufficient_privilege
    expect(del.code).toBe("42501");
  });

  it("the application role cannot change the schema", async () => {
    const ddl = await getPool().query(`create table hacked (id int)`).catch((e) => e);
    expect(ddl.code).toBe("42501");
  });
});
