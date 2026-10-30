/**
 * Owner's changes of 9 آبان ۱۴۰۵: several «عضو هدف» (with لگن and ستون مهره) and several «مسیر
 * بالینی» per episode, «سن» as free text, reopening a discharged episode, and deleting a patient
 * record or an episode (center admin, or a member the admin allows; mobile and non-resident
 * therapists by default). Deleted rows are hidden by row-level security, never erased.
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { can, type AuthContext } from "@/modules/auth/context";
import { createEpisode, deleteEpisode, getEpisode, listEpisodes, updateEpisode } from "@/modules/episodes/service";
import { decideMembership } from "@/modules/memberships/service";
import { createPatient, deletePatient, getPatient, searchPatients } from "@/modules/patients/service";
import { getSession, listModalityDefinitions, scheduleSession } from "@/modules/sessions/service";
import { addDaysIso } from "@/shared/dates/zoned";
import { todayIso } from "@/shared/dates/jalali";
import { AppError } from "@/shared/errors/app-error";
import { ageText } from "@/ui/labels";
import { addMember, closeMigrator, contextFor, createOrganization, migratorDb, newEpisodeInput, newPatientInput, resetDb } from "../support/fixtures";

const err = async (p: Promise<unknown>) => (await p.then(() => null).catch((e) => e)) as AppError | null;
let orgId: string;
let admin: AuthContext;
let clin: AuthContext;
let clinId: string;
let clinMembership: string;

beforeEach(async () => {
  await resetDb();
  const org = await createOrganization();
  orgId = org.organizationId;
  admin = await contextFor(org.adminUsername);
  const m = await addMember(admin, orgId, "clinician");
  clin = m.ctx;
  clinId = m.userId;
  clinMembership = m.membershipId;
});
afterAll(closeMigrator);

describe("episode choices", () => {
  it("records several tracks and target parts; one track stays the primary, several are «combined»", async () => {
    const p = await createPatient(clin, newPatientInput());
    const e = await createEpisode(clin, p.id, {
      ...newEpisodeInput({ primaryTrack: undefined, affectedLimbs: undefined }),
      tracks: ["orthopedics", "neurology"],
      targetBodyCodes: ["spine", "pelvis", "LH"],
    });
    const { episode } = await getEpisode(clin, e.id);
    expect(episode).toMatchObject({ primaryTrack: "combined", tracks: ["neurology", "orthopedics"], targetBodyCode: "LH" });
    expect(episode.targetBodyCodes).toEqual(["LH", "pelvis", "spine"]);
    expect(episode.affectedLimbs).toEqual(["LH"]);

    const single = await createEpisode(clin, p.id, { ...newEpisodeInput({ primaryTrack: undefined }), tracks: ["neurology"] });
    expect((await getEpisode(clin, single.id)).episode).toMatchObject({ primaryTrack: "neurology", tracks: ["neurology"] });
    // A neurology filter finds the combined episode too.
    const neuro = await listEpisodes(clin, { track: "neurology" });
    expect(neuro.items.map((x) => x.id).sort()).toEqual([e.id, single.id].sort());

    const none = await err(createEpisode(clin, p.id, { ...newEpisodeInput({ primaryTrack: undefined }), tracks: [] }));
    expect(none?.code).toBe("VALIDATION_ERROR");
  });

  it("keeps one «عضو هدف» per booking, as before", async () => {
    const p = await createPatient(clin, newPatientInput());
    const e = await createEpisode(clin, p.id, newEpisodeInput({ targetBodyCodes: ["pelvis"] }));
    const [svc] = await listModalityDefinitions(clin);
    const s = await scheduleSession(clin, e.id, {
      date: addDaysIso(todayIso(), 3),
      startTime: "09:00",
      endTime: "09:30",
      therapistId: clinId,
      modalityDefinitionIds: [svc.id],
      regionCode: "pelvis",
    });
    expect((await getSession(clin, s.id)).modalities[0].regionCode).toBe("pelvis");
  });

  it("stores «سن» as typed and shows a bare number in years", async () => {
    const p = await createPatient(clin, newPatientInput({ ageText: "۳" }));
    expect((await getPatient(clin, p.id)).ageText).toBe("۳");
    expect(ageText("۳")).toBe("۳ سال");
    expect(ageText("2")).toBe("۲ سال");
    expect(ageText("۸ ماه")).toBe("۸ ماه");
    expect(ageText("حدود ۵ سال")).toBe("حدود ۵ سال");
    expect(ageText("  ")).toBeNull();
  });

  it("reopens a discharged episode with a reason", async () => {
    const p = await createPatient(clin, newPatientInput());
    const e = await createEpisode(clin, p.id, newEpisodeInput());
    await updateEpisode(clin, e.id, { status: "discharged", endDate: "2026-10-05", dischargeReason: "بهبود" });
    expect((await err(updateEpisode(clin, e.id, { status: "active" })))?.code).toBe("VALIDATION_ERROR");
    expect((await err(updateEpisode(clin, e.id, { diagnosisText: "تغییر" })))?.code).toBe("BUSINESS_RULE");
    await updateEpisode(clin, e.id, { status: "active", statusReason: "عود علائم" });
    expect((await getEpisode(clin, e.id)).episode).toMatchObject({ status: "active", endDate: null, dischargeReason: null });
  });
});

describe("deleting records", () => {
  it("only the admin deletes by default; the admin can allow a therapist; mobile therapists have it", async () => {
    expect(can(admin, "record.delete")).toBe(true);
    expect(can(clin, "record.delete")).toBe(false);

    await decideMembership(admin, clinMembership, { action: "update", canDeleteRecords: "yes" });
    expect(can(await contextFor(await usernameOf(clinId)), "record.delete")).toBe(true);
    await decideMembership(admin, clinMembership, { action: "update", canDeleteRecords: "no" });
    expect(can(await contextFor(await usernameOf(clinId)), "record.delete")).toBe(false);

    const mobile = await addMember(admin, orgId, "clinician");
    await migratorDb().query("update clinician_profiles set employment_type_code = 'mobile' where user_id = $1", [mobile.userId]);
    expect(can(await contextFor(mobile.username), "record.delete")).toBe(true);
  });

  it("an episode and its sessions disappear everywhere, stay in the database, and future bookings are cancelled", async () => {
    const p = await createPatient(clin, newPatientInput());
    const keep = await createEpisode(clin, p.id, newEpisodeInput());
    const e = await createEpisode(clin, p.id, newEpisodeInput());
    const s = await scheduleSession(clin, e.id, { date: addDaysIso(todayIso(), 2), startTime: "10:00", endTime: "10:30", therapistId: clinId });

    expect((await err(deleteEpisode(clin, e.id, { reason: "ثبت اشتباه" })))?.code).toBe("FORBIDDEN");
    expect((await err(deleteEpisode(admin, e.id, { reason: "" })))?.code).toBe("VALIDATION_ERROR");
    await deleteEpisode(admin, e.id, { reason: "ثبت اشتباه" });

    expect((await err(getEpisode(admin, e.id)))?.code).toBe("NOT_FOUND");
    expect((await err(getSession(admin, s.id)))?.code).toBe("NOT_FOUND");
    expect((await listEpisodes(admin, { patientId: p.id })).items.map((x) => x.id)).toEqual([keep.id]);
    // The same slot is free again for the therapist.
    await scheduleSession(clin, keep.id, { date: addDaysIso(todayIso(), 2), startTime: "10:00", endTime: "10:30", therapistId: clinId });

    const { rows } = await migratorDb().query("select e.deleted_at is not null as deleted, s.status from rehabilitation_episodes e join treatment_sessions s on s.episode_id = e.id where e.id = $1", [e.id]);
    expect(rows).toEqual([{ deleted: true, status: "cancelled" }]);
    const audit = await migratorDb().query("select reason from audit_logs where action = 'episode.delete' and entity_id = $1", [e.id]);
    expect(audit.rows[0].reason).toBe("ثبت اشتباه");
  });

  it("a deleted patient leaves the list and search with all its episodes", async () => {
    const p = await createPatient(clin, newPatientInput({ name: "حذفی" }));
    const e = await createEpisode(clin, p.id, newEpisodeInput());
    const other = await createPatient(clin, newPatientInput());
    await deletePatient(admin, p.id, { reason: "پرونده تکراری" });

    expect((await err(getPatient(admin, p.id)))?.code).toBe("NOT_FOUND");
    expect((await err(getEpisode(admin, e.id)))?.code).toBe("NOT_FOUND");
    expect((await searchPatients(admin, {})).items.map((x) => x.id)).toEqual([other.id]);
    expect((await searchPatients(admin, { q: "حذفی" })).items).toEqual([]);
    expect((await err(createEpisode(clin, p.id, newEpisodeInput())))?.code).toBe("NOT_FOUND");
    const { rows } = await migratorDb().query("select deleted_at is not null as deleted, deleted_by from patients where id = $1", [p.id]);
    expect(rows[0]).toEqual({ deleted: true, deleted_by: admin.userId });
  });
});

async function usernameOf(userId: string): Promise<string> {
  const { rows } = await migratorDb().query("select username from users where id = $1", [userId]);
  return rows[0].username;
}
