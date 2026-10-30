/** Per-center service catalog: hide shared services, add own ones, version on parameter change. */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { AuthContext } from "@/modules/auth/context";
import { getBillingSettings, updateBillingSettings } from "@/modules/billing/service";
import { createEpisode } from "@/modules/episodes/service";
import { createModalityDefinition, listCatalog, setModalityHidden, setModalityStatus, updateModalityDefinition } from "@/modules/modalities/service";
import { createPatient } from "@/modules/patients/service";
import { addModality, getSession, listModalityDefinitions, scheduleSession } from "@/modules/sessions/service";
import type { AppError } from "@/shared/errors/app-error";
import { addMember, closeMigrator, contextFor, createOrganization, migratorDb, newEpisodeInput, newPatientInput, resetDb } from "../support/fixtures";

const err = async (p: Promise<unknown>) => (await p.then(() => null).catch((e) => e)) as AppError | null;

let admin: AuthContext;
let clinician: AuthContext;
let clinicianId: string;
let other: AuthContext;

beforeEach(async () => {
  await resetDb();
  const org = await createOrganization();
  admin = await contextFor(org.adminUsername);
  const m = await addMember(admin, org.organizationId, "clinician");
  clinician = m.ctx;
  clinicianId = m.userId;
  other = await contextFor((await createOrganization()).adminUsername);
});
afterAll(closeMigrator);

const hydro = {
  labelFa: "هیدروتراپی در استخر",
  parameters: [
    { labelFa: "دمای آب", type: "number", unit: "°C", min: "۲۵", max: "۳۴", step: "0.5" },
    { labelFa: "جلیقه", type: "option", options: "با جلیقه\nبدون جلیقه" },
  ],
};

describe("center service catalog", () => {
  it("a center hides a shared service it does not offer; other centers are unaffected", async () => {
    const [first] = await listModalityDefinitions(admin);
    expect((await err(setModalityHidden(clinician, first.id, true)))?.code).toBe("FORBIDDEN"); // template.manage
    await setModalityHidden(admin, first.id, true);
    expect((await listModalityDefinitions(clinician)).map((d) => d.id)).not.toContain(first.id);
    expect((await getBillingSettings(admin)).services.map((s) => s.id)).not.toContain(first.id);
    expect((await listModalityDefinitions(other)).map((d) => d.id)).toContain(first.id);
    expect((await listCatalog(admin)).find((d) => d.id === first.id)).toMatchObject({ hidden: true, isOwn: false });

    // Booking a hidden service is rejected, not only hidden from the list.
    const p = await createPatient(clinician, newPatientInput());
    const e = await createEpisode(clinician, p.id, newEpisodeInput());
    const day = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    expect(
      (await err(scheduleSession(clinician, e.id, { date: day, startTime: "09:00", endTime: "09:30", therapistId: clinicianId, modalityDefinitionIds: [first.id] })))?.code,
    ).toBe("VALIDATION_ERROR");
    await setModalityHidden(admin, first.id, false);
    expect((await listModalityDefinitions(clinician)).map((d) => d.id)).toContain(first.id);
    // Shared definitions themselves are read-only for the application.
    expect((await err(updateModalityDefinition(admin, first.id, hydro)))?.code).toBe("NOT_FOUND");
  });

  it("a center adds its own service with validated parameters, only for itself", async () => {
    expect((await err(createModalityDefinition(admin, { labelFa: "بد", parameters: [{ labelFa: "شدت", type: "number", min: "5", max: "1" }] })))?.code).toBe("VALIDATION_ERROR");
    expect((await err(createModalityDefinition(admin, { labelFa: "بد", parameters: [{ labelFa: "حالت", type: "option", options: "فقط یکی" }] })))?.code).toBe("VALIDATION_ERROR");
    const { id } = await createModalityDefinition(admin, hydro);
    const def = (await listModalityDefinitions(clinician)).find((d) => d.id === id)!;
    expect(def.parameterSchema).toEqual([
      { key: "p1", labelFa: "دمای آب", type: "number", unit: "°C", min: 25, max: 34, step: 0.5 },
      { key: "p2", labelFa: "جلیقه", type: "option", options: [{ value: "با جلیقه", labelFa: "با جلیقه" }, { value: "بدون جلیقه", labelFa: "بدون جلیقه" }] },
    ]);
    expect((await listModalityDefinitions(other)).map((d) => d.id)).not.toContain(id);
    expect((await err(setModalityStatus(other, id, "retired")))?.code).toBe("NOT_FOUND");

    const p = await createPatient(clinician, newPatientInput());
    const e = await createEpisode(clinician, p.id, newEpisodeInput());
    const s = await scheduleSession(clinician, e.id, { date: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10), startTime: "10:00", endTime: "10:30", therapistId: clinicianId });
    expect((await err(addModality(clinician, s.id, { modalityDefinitionId: id, parameters: { p1: "40" } })))?.code).toBe("VALIDATION_ERROR");
    await addModality(clinician, s.id, { modalityDefinitionId: id, parameters: { p1: "30", p2: "با جلیقه" } });
  });

  it("changing parameters of a used service makes a new version; past sessions keep the old one", async () => {
    const { id } = await createModalityDefinition(admin, hydro);
    await updateBillingSettings(admin, { prices: { [id]: "700000" } });
    // Unused: edited in place.
    expect(await updateModalityDefinition(admin, id, { ...hydro, labelFa: "هیدروتراپی" })).toEqual({ id, newVersion: false });

    const p = await createPatient(clinician, newPatientInput());
    const e = await createEpisode(clinician, p.id, newEpisodeInput());
    const s = await scheduleSession(clinician, e.id, { date: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10), startTime: "10:00", endTime: "10:30", therapistId: clinicianId, modalityDefinitionIds: [id] });
    const keep = [{ key: "p1", labelFa: "دمای آب", type: "number", unit: "°C", min: "25", max: "36" }, { key: "p2", labelFa: "جلیقه", type: "option", options: "با جلیقه\nبدون جلیقه" }];
    const v2 = await updateModalityDefinition(admin, id, { labelFa: "هیدروتراپی", parameters: keep });
    expect(v2.newVersion).toBe(true);
    expect(v2.id).not.toBe(id);

    const catalog = await listCatalog(admin);
    expect(catalog.find((d) => d.id === id)).toMatchObject({ status: "retired", version: 1, usage: 1 });
    expect(catalog.find((d) => d.id === v2.id)).toMatchObject({ status: "active", version: 2, price: 700000 }); // price carried over
    expect((await listModalityDefinitions(clinician)).map((d) => d.id)).not.toContain(id);
    expect((await getSession(clinician, s.id)).modalities[0].labelFa).toBe("هیدروتراپی"); // history still readable
    expect((await err(setModalityStatus(admin, id, "active")))?.code).toBe("BUSINESS_RULE"); // superseded
    // The database refuses changing a used schema or deleting a definition, whatever the caller.
    await expect(migratorDb().query(`update modality_definitions set parameter_schema = '[]' where id = $1`, [id])).rejects.toThrow(/cannot change/);
    await expect(migratorDb().query(`delete from modality_definitions where id = $1`, [v2.id])).rejects.toThrow(/never deleted/);
  });
});
