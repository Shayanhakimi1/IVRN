import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  deleteMyDocument,
  getOrganizationLogoUrls,
  listMemberDocuments,
  listMyDocuments,
  loadFileForDownload,
  setOrganizationLogo,
  uploadClinicianDocument,
} from "@/modules/files/service";
import { registerClinician } from "@/modules/memberships/service";
import { AppError } from "@/shared/errors/app-error";
import { readBytes } from "@/shared/storage/local";
import { verifyFileUrl } from "@/shared/storage/signed-url";
import { addMember, closeMigrator, contextFor, createOrganization, meta, migratorDb, PASSWORD, resetDb } from "../support/fixtures";

beforeEach(resetDb);
afterAll(closeMigrator);

const err = async (p: Promise<unknown>) => (await p.then(() => null).catch((e) => e)) as AppError | null;
const pdf = (text = "hello") => new TextEncoder().encode(`%PDF-1.7\n${text}\n%%EOF`);
const png = () => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const params = (url: string) => new URL(url, "http://x").searchParams;
const idOf = (url: string) => new URL(url, "http://x").pathname.split("/").pop()!;

describe("clinician documents", () => {
  it("stores the real bytes and rejects files whose content does not match an allowed type", async () => {
    const { organizationId, adminUsername } = await createOrganization();
    const clin = await addMember(await contextFor(adminUsername), organizationId, "clinician");

    // An HTML file renamed to .pdf is rejected by content, whatever its name says.
    const fake = await err(uploadClinicianDocument(clin.ctx, { name: "cv.pdf", bytes: new TextEncoder().encode("<script>alert(1)</script>") }, "degree"));
    expect(fake?.details).toEqual([expect.objectContaining({ field: "file" })]);
    expect((await err(uploadClinicianDocument(clin.ctx, { name: "x.pdf", bytes: pdf() }, "passport")))?.code).toBe("VALIDATION_ERROR");
    expect((await err(uploadClinicianDocument(clin.ctx, { name: "x.pdf", bytes: new Uint8Array(9 * 1024 * 1024).fill(0x25) }, "degree")))?.code).toBe(
      "VALIDATION_ERROR",
    );

    await uploadClinicianDocument(clin.ctx, { name: "..\\..\\مدرک.pdf", bytes: pdf("degree") }, "degree");
    const [doc] = await listMyDocuments(clin.ctx);
    expect(doc.originalName).toBe("مدرک.pdf"); // path parts stripped
    expect(doc.mimeType).toBe("application/pdf");

    const stored = await loadFileForDownload(doc.id);
    expect(new TextDecoder().decode(await readBytes(stored!.storageKey))).toContain("degree");
  });

  it("links are time-limited, tamper-proof and name the viewer", async () => {
    const { organizationId, adminUsername } = await createOrganization();
    const clin = await addMember(await contextFor(adminUsername), organizationId, "clinician");
    await uploadClinicianDocument(clin.ctx, { name: "a.pdf", bytes: pdf() }, "vet_license");
    const [doc] = await listMyDocuments(clin.ctx);

    const q = params(doc.viewUrl);
    expect(verifyFileUrl(doc.id, q)?.viewer).toBe(clin.userId);
    // Same signature for a different file, a changed viewer or an extended expiry is invalid.
    expect(verifyFileUrl("00000000-0000-0000-0000-000000000000", q)).toBeNull();
    const forged = new URLSearchParams(q);
    forged.set("v", "someone-else");
    expect(verifyFileUrl(doc.id, forged)).toBeNull();
    const extended = new URLSearchParams(q);
    extended.set("e", String(Number(q.get("e")) + 3600));
    expect(verifyFileUrl(doc.id, extended)).toBeNull();
    const expired = new URLSearchParams(q);
    expired.set("e", "1000");
    expect(verifyFileUrl(doc.id, expired)).toBeNull();
  });

  it("admins see applicants' documents only in their own center", async () => {
    const a = await createOrganization();
    const b = await createOrganization();
    const adminA = await contextFor(a.adminUsername);
    const adminB = await contextFor(b.adminUsername);
    const { userId } = await registerClinician(
      { account: { username: "applicant.doc", password: PASSWORD, fullName: "متقاضی", mobile: "09120001122" }, profile: {}, organizationId: a.organizationId },
      meta(),
    );
    const applicant = await contextFor("applicant.doc");
    await uploadClinicianDocument(applicant, { name: "d.pdf", bytes: pdf() }, "degree");

    expect((await listMemberDocuments(adminA)).get(userId)).toHaveLength(1);
    expect((await listMemberDocuments(adminB)).get(userId)).toBeUndefined();
    const clinA = await addMember(adminA, a.organizationId, "clinician");
    expect((await err(listMemberDocuments(clinA.ctx)))?.code).toBe("FORBIDDEN");
  });

  it("only the owner deletes; the bytes are removed and the row kept for the audit trail", async () => {
    const { organizationId, adminUsername } = await createOrganization();
    const admin = await contextFor(adminUsername);
    const clin = await addMember(admin, organizationId, "clinician");
    await uploadClinicianDocument(clin.ctx, { name: "d.pdf", bytes: pdf() }, "degree");
    const [doc] = await listMyDocuments(clin.ctx);
    const { storageKey } = (await loadFileForDownload(doc.id))!;

    expect((await err(deleteMyDocument(admin, doc.id)))?.code).toBe("NOT_FOUND");
    await deleteMyDocument(clin.ctx, doc.id);
    expect(await loadFileForDownload(doc.id)).toBeNull();
    expect(await err(readBytes(storageKey))).toBeTruthy();
    const { rows } = await migratorDb().query(`select deleted_at is not null as deleted from files where id = $1`, [doc.id]);
    expect(rows[0].deleted).toBe(true);
  });
});

describe("organization logo", () => {
  it("accepts images only, replaces the previous logo and needs org.manage", async () => {
    const { organizationId, adminUsername } = await createOrganization();
    const admin = await contextFor(adminUsername);
    expect((await err(setOrganizationLogo(admin, { name: "logo.pdf", bytes: pdf() })))?.code).toBe("VALIDATION_ERROR");
    await setOrganizationLogo(admin, { name: "a.png", bytes: png() });
    const first = (await getOrganizationLogoUrls(admin.userId, [organizationId])).get(organizationId)!;
    await setOrganizationLogo(admin, { name: "b.png", bytes: png() });
    const second = (await getOrganizationLogoUrls(admin.userId, [organizationId])).get(organizationId)!;
    expect(idOf(second)).not.toBe(idOf(first));
    expect(await loadFileForDownload(idOf(first))).toBeNull();

    const clin = await addMember(admin, organizationId, "clinician");
    expect((await err(setOrganizationLogo(clin.ctx, { name: "c.png", bytes: png() })))?.code).toBe("FORBIDDEN");
  });
});
