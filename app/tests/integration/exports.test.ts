/** Data exports (D-11): permissions, anonymization, owner-only download, expiry. */
import { inflateRawSync } from "node:zlib";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { AuthContext } from "@/modules/auth/context";
import { createEpisode } from "@/modules/episodes/service";
import { createExport, downloadExport, listExports } from "@/modules/exports/service";
import { listNotifications } from "@/modules/notifications/service";
import { createPatient } from "@/modules/patients/service";
import { listModalityDefinitions, scheduleSession } from "@/modules/sessions/service";
import type { AppError } from "@/shared/errors/app-error";
import { addMember, closeMigrator, contextFor, createOrganization, migratorDb, newEpisodeInput, resetDb } from "../support/fixtures";

const err = async (p: Promise<unknown>) => (await p.then(() => null).catch((e) => e)) as AppError | null;

/** Entry name → text of a ZIP (XLSX or CSV bundle). */
function unzip(bytes: Uint8Array) {
  const b = Buffer.from(bytes);
  const eocd = b.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  let p = b.readUInt32LE(eocd + 16);
  const out = new Map<string, string>();
  for (let i = 0; i < b.readUInt16LE(eocd + 10); i++) {
    const size = b.readUInt32LE(p + 20);
    const nameLen = b.readUInt16LE(p + 28);
    const local = b.readUInt32LE(p + 42);
    const start = local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28);
    out.set(b.subarray(p + 46, p + 46 + nameLen).toString("utf8"), inflateRawSync(b.subarray(start, start + size)).toString("utf8"));
    p += 46 + nameLen;
  }
  return out;
}

let admin: AuthContext;
let clinician: AuthContext;
let clinicianId: string;
let researcher: AuthContext;

beforeEach(async () => {
  await resetDb();
  const org = await createOrganization();
  admin = await contextFor(org.adminUsername);
  const c = await addMember(admin, org.organizationId, "clinician");
  clinician = c.ctx;
  clinicianId = c.userId;
  researcher = (await addMember(admin, org.organizationId, "researcher")).ctx;
  const p = await createPatient(clinician, {
    patient: { name: "شادو", speciesCode: "dog", sexCode: "male", breed: "هاسکی", birthDate: "2022-04-01" },
    owners: [{ owner: { fullName: "نگین صالحی", mobile: "09127778899" }, isPrimary: true }],
  });
  const e = await createEpisode(clinician, p.id, { ...newEpisodeInput(), diagnosisText: "آرتروز آرنج — صاحب: نگین صالحی", startDate: "2026-09-01", diagnosisCode: "M19" });
  const [svc] = await listModalityDefinitions(clinician);
  await scheduleSession(clinician, e.id, { date: "2026-09-05", startTime: "10:00", endTime: "10:30", therapistId: clinicianId, modalityDefinitionIds: [svc.id] });
});
afterAll(closeMigrator);

describe("data exports", () => {
  it("operational exports are identifiable and limited to report.export", async () => {
    expect((await err(createExport(researcher, { kind: "patients" })))?.code).toBe("FORBIDDEN");
    const x = await createExport(admin, { kind: "patients", format: "csv" });
    expect(x.rowCount).toBe(1);
    const file = await downloadExport(admin, x.id);
    const text = file.bytes.toString("utf8");
    expect(file.mimeType).toMatch(/text\/csv/);
    expect(text).toContain("شادو");
    expect(text).toContain("09127778899");

    const sessions = await downloadExport(admin, (await createExport(admin, { kind: "sessions", format: "xlsx", from: "2026-09-01", to: "2026-09-30" })).id);
    const sheet = unzip(sessions.bytes).get("xl/worksheets/sheet1.xml")!;
    expect(sheet).toContain("1405/06/14"); // 2026-09-05 in the Jalali calendar
    expect(sheet).toContain('rightToLeft="1"');
    expect((await createExport(admin, { kind: "sessions", from: "2026-10-01" })).rowCount).toBe(0);
    expect((await err(createExport(admin, { kind: "sessions", from: "2026-10-01", to: "2026-09-01" })))?.code).toBe("VALIDATION_ERROR");
  });

  it("the research export has pseudonyms and day offsets, and nothing that names anyone", async () => {
    expect((await err(createExport(clinician, { kind: "research" })))?.code).toBe("FORBIDDEN");
    const x = await createExport(researcher, { kind: "research", format: "csv" });
    const files = unzip((await downloadExport(researcher, x.id)).bytes);
    expect([...files.keys()].sort()).toEqual(["dictionary.csv", "episodes.csv", "goals.csv", "measurements.csv", "sessions.csv"]);
    const all = [...files.values()].join("\n");
    for (const secret of ["شادو", "نگین", "09127778899", "آرتروز", "2026-09-01", "1405/06/10"]) expect(all).not.toContain(secret);
    const episodes = files.get("episodes.csv")!.split("\r\n");
    const row = episodes[1].split(",");
    expect(row[0]).toMatch(/^P-[0-9A-F]{10}$/);
    expect(row[1]).toMatch(/^E-[0-9A-F]{10}$/);
    expect(row).toEqual(expect.arrayContaining(["dog", "هاسکی", "M19", "1405", "53"])); // age 53 months at start
    expect(files.get("sessions.csv")!).toContain(`${row[1]},4,scheduled`); // day 4 of the episode
    // The same patient keeps the same code in the next export.
    const again = unzip((await downloadExport(researcher, (await createExport(researcher, { kind: "research", format: "csv" })).id)).bytes);
    expect(again.get("episodes.csv")!.split("\r\n")[1].split(",")[0]).toBe(row[0]);
  });

  it("only the requester downloads, only until it expires; the file is then removed", async () => {
    const x = await createExport(admin, { kind: "episodes" });
    expect((await listNotifications(admin)).items[0]).toMatchObject({ kind: "export_ready", href: "/exports" });
    expect((await err(downloadExport(clinician, x.id)))?.code).toBe("NOT_FOUND"); // someone else's export
    expect(await listExports(clinician)).toHaveLength(0);
    await downloadExport(admin, x.id);
    expect((await listExports(admin))[0]).toMatchObject({ downloadCount: 1, available: true });
    const { rows } = await migratorDb().query(`select count(*)::int as n from audit_logs where action = 'export.download' and entity_id = $1`, [x.id]);
    expect(rows[0].n).toBe(1);

    await migratorDb().query(`update data_exports set expires_at = now() - interval '1 minute' where id = $1`, [x.id]);
    expect((await err(downloadExport(admin, x.id)))?.code).toBe("BUSINESS_RULE");
    const [listed] = await listExports(admin); // listing purges expired files
    expect(listed).toMatchObject({ available: false });
    const purged = await migratorDb().query(`select storage_key, purged_at from data_exports where id = $1`, [x.id]);
    expect(purged.rows[0].storage_key).toBeNull();
    expect(purged.rows[0].purged_at).not.toBeNull();
  });
});
