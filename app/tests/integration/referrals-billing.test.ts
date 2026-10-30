/**
 * Referrals with diagnostic imaging (D-23), admin-created accounts, and billing with owner
 * invoice links (D-24).
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { AuthContext } from "@/modules/auth/context";
import { resetPasswordWithToken } from "@/modules/auth/passwords";
import { getBillingSettings, getPublicInvoice, getSessionBilling, issueInvoice, listEpisodeBilling, listInvoices, updateBillingSettings, voidInvoice } from "@/modules/billing/service";
import { createEpisode } from "@/modules/episodes/service";
import { createMemberAccount } from "@/modules/memberships/service";
import { updateCurrentOrganization } from "@/modules/organizations/service";
import { createPatient, searchPatients } from "@/modules/patients/service";
import {
  acceptReferral,
  addReferralImage,
  createReferral,
  declineReferral,
  getReferral,
  listEpisodeImages,
  listReferrals,
  listReferralTargets,
} from "@/modules/referrals/service";
import { addModality, getSession, scheduleSession, updateModality } from "@/modules/sessions/service";
import { listModalityDefinitions } from "@/modules/sessions/service";
import { AppError } from "@/shared/errors/app-error";
import { addMember, closeMigrator, contextFor, createOrganization, meta, migratorDb, newEpisodeInput, newPatientInput, PASSWORD, resetDb } from "../support/fixtures";

const err = async (p: Promise<unknown>) => (await p.then(() => null).catch((e) => e)) as AppError | null;
const png = (n = 64) => ({ name: "radiograph-stifle.png", bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array(n).fill(7)]) });

let hospitalAdmin: AuthContext;
let physio: AuthContext;
let physioId: string;
let hospitalId: string;

const referralInput = (over: Record<string, unknown> = {}) => ({
  targetOrganizationId: hospitalId,
  targetTherapistId: physioId,
  patient: { name: "جکی", speciesCode: "dog", sexCode: "male", breed: "ژرمن شپرد" },
  owner: { fullName: "رضا کاظمی", mobile: "09121234500" },
  clinical: {
    diagnosisText: "پارگی رباط صلیبی قدامی پای راست",
    surgeryPerformed: "TPLO",
    surgeryDate: "2026-10-10",
    targetBodyCode: "RH",
    weightKg: "32",
    surgeryDescription: "استئوتومی سطح تیبیا با پلاک قفل‌شونده",
    prescription: "ترامادول",
  },
  referrerNote: "از هفته‌ی دوم فیزیوتراپی شروع شود.",
  ...over,
});

/** A surgery-department account created by the center admin, with its password set via the link. */
async function referrerAccount(admin: AuthContext, username: string) {
  const acc = await createMemberAccount(admin, { username, fullName: "دکتر جراح", mobile: "09123330000", roleCode: "referrer" });
  const token = acc.setPasswordUrl.split("/").pop()!;
  await resetPasswordWithToken(token, { newPassword: PASSWORD, passwordRepeat: PASSWORD }, meta());
  return contextFor(username);
}

beforeEach(async () => {
  await resetDb();
  const org = await createOrganization({ name: "بیمارستان دامپزشکی آزمایشی" });
  hospitalId = org.organizationId;
  hospitalAdmin = await contextFor(org.adminUsername);
  const p = await addMember(hospitalAdmin, hospitalId, "clinician");
  physio = p.ctx;
  physioId = p.userId;
});
afterAll(closeMigrator);

describe("referrals inside a hospital (surgery → physiotherapy)", () => {
  it("a referrer account sends a referral with imaging; a physiotherapist accepts it into a new episode", async () => {
    const surgeon = await referrerAccount(hospitalAdmin, "surgery.dr1");
    expect((await err(searchPatients(surgeon, {})))?.code).toBe("FORBIDDEN"); // no access to the center's records
    expect((await listReferralTargets(surgeon)).find((t) => t.id === hospitalId)?.therapists.map((t) => t.id)).toContain(physioId);

    const r = await createReferral(surgeon, referralInput());
    await addReferralImage(surgeon, r.id, png(), { kind: "radiograph", caption: "زانوی راست، نمای جانبی" });
    expect((await err(addReferralImage(surgeon, r.id, { name: "x.exe", bytes: new Uint8Array([77, 90, 0, 0]) }, { kind: "other" })))?.code).toBe("VALIDATION_ERROR");

    // Another referrer of the same center does not see it; the physiotherapy inbox does.
    const other = await referrerAccount(hospitalAdmin, "surgery.dr2");
    expect((await err(getReferral(other, r.id)))?.code).toBe("NOT_FOUND");
    expect(await listReferrals(other, { box: "sent" })).toHaveLength(0);
    const inbox = await listReferrals(physio, { box: "inbox" });
    expect(inbox).toHaveLength(1);
    expect(inbox[0]).toMatchObject({ petName: "جکی", status: "submitted", imageCount: 1, therapistName: expect.any(String) });

    // Imaging comes only from the referring surgeon; the physiotherapy side views it.
    expect((await err(addReferralImage(physio, r.id, png(), { kind: "ultrasound" })))?.code).toBe("FORBIDDEN");
    const detail = await getReferral(physio, r.id);
    expect(detail.side).toBe("target");
    expect(detail.images[0].url).toMatch(/^\/api\/v1\/files\//);

    // Accepting builds a clinical episode: physiotherapists and the center admin, not reception.
    const reception = (await addMember(hospitalAdmin, hospitalId, "reception")).ctx;
    expect((await err(acceptReferral(reception, r.id, { primaryTrack: "orthopedics" })))?.code).toBe("FORBIDDEN");
    const accepted = await acceptReferral(physio, r.id, { primaryTrack: "orthopedics" });
    expect((await err(acceptReferral(physio, r.id, { primaryTrack: "orthopedics" })))?.code).toBe("BUSINESS_RULE");
    const images = await listEpisodeImages(physio, accepted.episodeId);
    expect(images).toHaveLength(1);
    expect(images[0]).toMatchObject({ kind: "radiograph", fromReferral: true });
    const { rows } = await migratorDb().query(
      `select e.surgery_performed, e.target_body_code, e.referral_source, e.responsible_clinician_id, p.name, o.full_name
         from rehabilitation_episodes e join patients p on p.id = e.patient_id
         join patient_owners po on po.patient_id = p.id join owners o on o.id = po.owner_id where e.id = $1`,
      [accepted.episodeId],
    );
    expect(rows[0]).toMatchObject({ surgery_performed: "TPLO", target_body_code: "RH", referral_source: "surgery_ward", responsible_clinician_id: physioId, name: "جکی", full_name: "رضا کاظمی" });
    expect((await getReferral(surgeon, r.id)).referral.status).toBe("accepted"); // the referrer follows the status
  });

  it("an accepted referral that matches an existing patient asks first, then joins the existing record", async () => {
    const existing = await createPatient(physio, { patient: { name: "جکی", speciesCode: "dog", sexCode: "male" }, owners: [{ owner: { fullName: "رضا کاظمی", mobile: "09121234500" } }] });
    // Referrals flow one way: the physiotherapy center receives, it never sends.
    expect((await err(createReferral(physio, referralInput({ targetTherapistId: null }))))?.code).toBe("FORBIDDEN");
    expect((await err(createReferral(hospitalAdmin, referralInput({ targetTherapistId: null }))))?.code).toBe("FORBIDDEN");
    const surgeon = await referrerAccount(hospitalAdmin, "surgery.dup");
    const r = await createReferral(surgeon, referralInput({ targetTherapistId: null }));
    const dup = await err(acceptReferral(physio, r.id, { primaryTrack: "orthopedics" }));
    expect(dup?.code).toBe("CONFLICT");
    expect((await getReferral(physio, r.id)).referral.status).toBe("submitted"); // nothing half-done
    const ok = await acceptReferral(physio, r.id, { primaryTrack: "orthopedics", existingPatientId: existing.id });
    expect(ok.patientId).toBe(existing.id);
  });
});

describe("referrals between centers", () => {
  it("an outside clinic refers; only the two centers see it; a decline keeps its reason", async () => {
    const clinic = await createOrganization({ name: "کلینیک دامپزشکی ارجاع‌دهنده" });
    const clinicAdmin = await contextFor(clinic.adminUsername);
    await updateCurrentOrganization(clinicAdmin, { acceptsReferrals: false });
    const outsider = await createOrganization();
    const outsiderClin = (await addMember(await contextFor(outsider.adminUsername), outsider.organizationId, "clinician")).ctx;

    expect((await listReferralTargets(clinicAdmin)).map((t) => t.id)).not.toContain(clinic.organizationId);
    expect((await err(createReferral(clinicAdmin, referralInput({ targetOrganizationId: clinic.organizationId, targetTherapistId: null }))))?.code).toBe("VALIDATION_ERROR");
    const r = await createReferral(clinicAdmin, referralInput());

    expect((await err(getReferral(outsiderClin, r.id)))?.code).toBe("NOT_FOUND");
    expect((await err(declineReferral(clinicAdmin, r.id, { reason: "x".repeat(10) })))?.code).toBe("FORBIDDEN"); // the sender cannot decide
    await declineReferral(hospitalAdmin, r.id, { reason: "ظرفیت این ماه تکمیل است؛ مرکز دیگری انتخاب شود." });
    const seen = await getReferral(clinicAdmin, r.id);
    expect(seen.referral).toMatchObject({ status: "declined", decisionReason: expect.stringContaining("ظرفیت") });
    await expect(migratorDb().query(`update referrals set status = 'submitted' where id = $1`, [r.id])).rejects.toThrow(/already declined/);
  });
});

describe("billing and the owner's invoice link", () => {
  it("fees come from the center's price list; therapists change them only when allowed", async () => {
    const svc = (await listModalityDefinitions(physio))[0];
    expect((await err(updateBillingSettings(physio, { prices: { [svc.id]: "500000" } })))?.code).toBe("FORBIDDEN");
    await updateBillingSettings(hospitalAdmin, { prices: { [svc.id]: "۸۵۰,۰۰۰" } });
    expect((await getBillingSettings(physio)).services.find((s) => s.id === svc.id)?.price).toBe(850000);

    const p = await createPatient(physio, newPatientInput());
    const e = await createEpisode(physio, p.id, newEpisodeInput());
    const day = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
    expect(
      (await err(scheduleSession(physio, e.id, { date: day, startTime: "10:00", endTime: "10:30", therapistId: physioId, modalityDefinitionIds: [svc.id], fees: { [svc.id]: "900000" } })))?.code,
    ).toBe("VALIDATION_ERROR");
    const s = await scheduleSession(physio, e.id, { date: day, startTime: "10:00", endTime: "10:30", therapistId: physioId, modalityDefinitionIds: [svc.id] });
    const [row] = (await getSession(physio, s.id)).modalities;
    expect(row.feeAmount).toBe(850000);

    await updateBillingSettings(hospitalAdmin, { therapistCanEditFees: "true" });
    await updateModality(physio, row.id, { feeAmount: "900000" });
    expect((await getSession(physio, s.id)).modalities[0].feeAmount).toBe(900000);
  });

  it("one invoice per session day, after the session; the link opens without signing in; voiding releases the services", async () => {
    const [a, b, extra] = await listModalityDefinitions(physio);
    await updateBillingSettings(hospitalAdmin, { prices: { [a.id]: "850000", [b.id]: "1200000", [extra.id]: "300000" } });
    const p = await createPatient(physio, newPatientInput({ name: "لوسی" }));
    const e = await createEpisode(physio, p.id, newEpisodeInput());
    const iso = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
    const later = await scheduleSession(physio, e.id, { date: iso(3), startTime: "11:00", endTime: "11:30", therapistId: physioId, modalityDefinitionIds: [a.id] });
    const held = await scheduleSession(physio, e.id, { date: iso(-1), startTime: "11:00", endTime: "11:30", therapistId: physioId, modalityDefinitionIds: [a.id, b.id] });

    // The upcoming session shows its day's invoice but cannot be invoiced yet.
    const upcoming = await getSessionBilling(physio, later.id);
    expect(upcoming).toMatchObject({ ended: false, canIssue: false, total: 850000 });
    expect((await err(issueInvoice(physio, later.id)))?.code).toBe("BUSINESS_RULE");

    const day = await getSessionBilling(physio, held.id);
    expect(day).toMatchObject({ ended: true, canIssue: true, total: 2050000, localDate: iso(-1) });
    expect(day!.services.map((x) => x.feeAmount)).toEqual([850000, 1200000]);
    const inv = await issueInvoice(physio, held.id);
    expect(inv).toMatchObject({ number: 1, total: 2050000 });
    expect((await err(issueInvoice(physio, held.id)))?.code).toBe("BUSINESS_RULE"); // nothing left to invoice
    await updateBillingSettings(hospitalAdmin, { therapistCanEditFees: "true" });
    const [rowA] = (await getSession(physio, held.id)).modalities;
    expect((await err(updateModality(physio, rowA.id, { feeAmount: "1" })))?.code).toBe("VALIDATION_ERROR"); // frozen while invoiced

    const token = inv.url.split("/i/")[1];
    const pub = await getPublicInvoice(token);
    expect(pub).toMatchObject({ number: 1, totalAmount: 2050000, status: "issued" });
    expect(pub!.snapshot.center.name).toBe("بیمارستان دامپزشکی آزمایشی");
    expect(pub!.snapshot.patient.name).toBe("لوسی");
    expect(pub!.snapshot.lines.map((l) => [l.date, l.amount])).toEqual([[iso(-1), 850000], [iso(-1), 1200000]]);
    expect(await getPublicInvoice(token.slice(0, -2) + "xx")).toBeNull(); // a guessed token shows nothing
    expect((await listInvoices(physio, e.id))[0].url).toBe(inv.url); // the same link can be copied again

    // A service added to that day afterwards gets a supplementary invoice for that day only.
    await addModality(physio, held.id, { modalityDefinitionId: extra.id });
    const days = await listEpisodeBilling(physio, e.id);
    expect(days.map((d) => d.sessionId)).toEqual([later.id, held.id]); // newest first
    expect(days[1]).toMatchObject({ pendingCount: 1, pendingTotal: 300000, canIssue: true });
    expect((await issueInvoice(physio, held.id)).total).toBe(300000);

    expect((await err(voidInvoice(physio, inv.id, { reason: "اشتباه در خدمات" })))?.code).toBe("FORBIDDEN");
    await voidInvoice(hospitalAdmin, inv.id, { reason: "اشتباه در خدمات" });
    expect((await getPublicInvoice(token))?.status).toBe("void");
    const again = await issueInvoice(physio, held.id);
    expect(again).toMatchObject({ number: 3, total: 2050000 });
    await expect(migratorDb().query(`update invoices set total_amount = 1 where id = $1`, [again.id])).rejects.toThrow(/only be voided/);
    await expect(migratorDb().query(`delete from invoices where id = $1`, [again.id])).rejects.toThrow(/never deleted/);
  });
});
