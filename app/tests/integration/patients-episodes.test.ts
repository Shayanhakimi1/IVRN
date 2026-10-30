import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { AuthContext } from "@/modules/auth/context";
import { createEpisode, getEpisode, listEpisodes, updateEpisode } from "@/modules/episodes/service";
import { createFacility, listFacilities } from "@/modules/organizations/service";
import { createPatient, getPatient, searchPatients, updatePatient } from "@/modules/patients/service";
import { AppError } from "@/shared/errors/app-error";
import {
  addMember,
  closeMigrator,
  contextFor,
  createOrganization,
  newEpisodeInput,
  newPatientInput,
  resetDb,
} from "../support/fixtures";

let orgId: string;
let admin: AuthContext;
let clinician: AuthContext;

beforeEach(async () => {
  await resetDb();
  const org = await createOrganization();
  orgId = org.organizationId;
  admin = await contextFor(org.adminUsername);
  clinician = (await addMember(admin, orgId, "clinician")).ctx;
});
afterAll(closeMigrator);

const err = async (p: Promise<unknown>) => (await p.then(() => null).catch((e) => e)) as AppError | null;

describe("patients (legacy Admission → patients/owners)", () => {
  it("assigns sequential local codes per organization and links the primary owner", async () => {
    const p1 = await createPatient(clinician, newPatientInput());
    const p2 = await createPatient(clinician, newPatientInput({ speciesCode: "cat" }));
    expect(p1.localPatientCode).toBe("P-00001");
    expect(p2.localPatientCode).toBe("P-00002");
    const full = await getPatient(clinician, p1.id);
    expect(full.owners).toHaveLength(1);
    expect(full.owners[0].isPrimary).toBe(true);
  });

  it("normalizes Persian digits and Arabic letters", async () => {
    const p = await createPatient(clinician, {
      patient: { name: "كيتي", speciesCode: "cat" },
      owners: [{ owner: { fullName: "علي رضايي", mobile: "۰۹۱۲ ۳۴۵ ۶۷۸۹" } }],
    });
    const full = await getPatient(clinician, p.id);
    expect(full.name).toBe("کیتی");
    expect(full.owners[0].fullName).toBe("علی رضایی");
    expect(full.owners[0].mobile).toBe("09123456789");
  });

  it("flags suspected duplicates and allows an explicit confirmation (§5.1)", async () => {
    await createPatient(clinician, newPatientInput({ name: "رکس" }));
    const dupByName = await err(createPatient(clinician, newPatientInput({ name: "رکس" })));
    expect(dupByName?.code).toBe("CONFLICT");
    expect((dupByName?.details as { reason: string }).reason).toBe("DUPLICATE_PATIENT_SUSPECTED");

    const confirmed = await createPatient(clinician, { ...newPatientInput({ name: "رکس" }), confirmNew: true });
    expect(confirmed.localPatientCode).toBe("P-00002");

    // Same species + same owner mobile, different name.
    const first = await createPatient(clinician, {
      patient: { name: "لوسی", speciesCode: "dog" },
      owners: [{ owner: { fullName: "مالک", mobile: "09350000001" } }],
    });
    const dupByOwner = await err(
      createPatient(clinician, {
        patient: { name: "لوسی دوم", speciesCode: "dog" },
        owners: [{ owner: { fullName: "مالک", mobile: "09350000001" } }],
      }),
    );
    expect(dupByOwner?.code).toBe("CONFLICT");
    expect(first).toBeTruthy();
  });

  it("enforces the common-form rules (§6.1)", async () => {
    const other = await err(createPatient(clinician, newPatientInput({ speciesCode: "other" })));
    expect(other?.code).toBe("VALIDATION_ERROR");
    const future = await err(createPatient(clinician, newPatientInput({ birthDate: "2999-01-01" })));
    expect(future?.code).toBe("VALIDATION_ERROR");

    const p = await createPatient(clinician, newPatientInput({ speciesCode: "other", speciesOther: "خرگوش" }));
    const full = await getPatient(clinician, p.id);
    expect(full.birthDatePrecision).toBe("unknown");
    expect(full.birthDate).toBeNull();

    await updatePatient(clinician, p.id, { birthDate: "2020-05-01" });
    expect((await getPatient(clinician, p.id)).birthDatePrecision).toBe("exact");
  });

  it("searches by name, code and owner", async () => {
    await createPatient(clinician, {
      patient: { name: "بیسکویت", speciesCode: "dog" },
      owners: [{ owner: { fullName: "سارا کریمی", mobile: "09121231234" } }],
    });
    expect((await searchPatients(clinician, { q: "بیسکو" })).items).toHaveLength(1);
    expect((await searchPatients(clinician, { q: "P-00001" })).items).toHaveLength(1);
    expect((await searchPatients(clinician, { q: "کریمی" })).items).toHaveLength(1);
    expect((await searchPatients(clinician, { ownerMobile: "۱۲۳۱۲۳۴" })).items).toHaveLength(1);
  });
});

describe("rehabilitation episodes", () => {
  it("creates an active case shown in the case list with owner and clinician (legacy CaseList)", async () => {
    const p = await createPatient(clinician, newPatientInput());
    const e = await createEpisode(clinician, p.id, newEpisodeInput());
    const list = await listEpisodes(clinician, { status: "active" });
    expect(list.items).toHaveLength(1);
    expect(list.items[0].id).toBe(e.id);
    expect(list.items[0].ownerName).toBe("مالک آزمایشی");
    expect(list.items[0].clinicianName).toBe("کاربر clinician");
    // One patient can have several independent episodes (AC-01).
    await createEpisode(clinician, p.id, newEpisodeInput({ primaryTrack: "neurology" }));
    expect((await listEpisodes(clinician, { patientId: p.id })).items).toHaveLength(2);
  });

  it("requires a reason to change status and both end date and reason to discharge", async () => {
    const p = await createPatient(clinician, newPatientInput());
    const e = await createEpisode(clinician, p.id, newEpisodeInput());
    expect((await err(updateEpisode(clinician, e.id, { status: "paused" })))?.code).toBe("VALIDATION_ERROR");
    await updateEpisode(clinician, e.id, { status: "paused", statusReason: "سفر صاحب" });
    expect((await err(updateEpisode(clinician, e.id, { status: "discharged" })))?.code).toBe("VALIDATION_ERROR");
    expect(
      (await err(updateEpisode(clinician, e.id, { status: "discharged", endDate: "2026-09-01", dischargeReason: "x" })))?.code,
    ).toBe("VALIDATION_ERROR"); // before start date
    await updateEpisode(clinician, e.id, { status: "discharged", endDate: "2026-10-15", dischargeReason: "بهبود کامل" });
    // A discharged episode is closed; a new visit needs a new episode.
    expect((await err(updateEpisode(clinician, e.id, { notes: "x" })))?.code).toBe("BUSINESS_RULE");
  });

  it("validates the responsible clinician", async () => {
    const p = await createPatient(clinician, newPatientInput());
    const reception = await addMember(admin, orgId, "reception");
    const bad = await err(createEpisode(clinician, p.id, newEpisodeInput({ responsibleClinicianId: reception.userId })));
    expect(bad?.code).toBe("VALIDATION_ERROR");
  });

  it("hides episodes of facilities the member is not assigned to (D-09)", async () => {
    const branch = await createFacility(admin, { code: "north", name: "شعبه شمال" });
    const restricted = await addMember(admin, orgId, "clinician", [branch.id]);
    const p = await createPatient(clinician, newPatientInput());
    const main = (await listFacilities(clinician)).find((f) => f.code === "main")!;
    // With two facilities the facility must now be chosen explicitly.
    expect((await err(createEpisode(clinician, p.id, newEpisodeInput())))?.code).toBe("VALIDATION_ERROR");
    const mainEpisode = await createEpisode(clinician, p.id, newEpisodeInput({ facilityId: main.id }));
    expect((await err(getEpisode(restricted.ctx, mainEpisode.id)))?.code).toBe("NOT_FOUND");
    expect((await listEpisodes(restricted.ctx, {})).items).toHaveLength(0);
    const northEpisode = await createEpisode(restricted.ctx, p.id, newEpisodeInput({ facilityId: branch.id }));
    expect((await getEpisode(restricted.ctx, northEpisode.id)).episode.id).toBe(northEpisode.id);
  });
});
