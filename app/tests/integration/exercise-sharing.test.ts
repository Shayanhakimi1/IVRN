/**
 * Training videos (owner, 12 آبان ۱۴۰۵): large phone videos stream to disk; the center admin shows
 * a guide to other centers, which may add it; whoever made a guide (or the admin) deletes it; the
 * platform admin manages every center's media and which centers may upload.
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { AuthContext } from "@/modules/auth/context";
import { createEpisode } from "@/modules/episodes/service";
import {
  addGuideMediaStream,
  adoptGuide,
  appendUploadChunk,
  completeGuideUpload,
  getUploadProgress,
  startGuideUpload,
  canUploadMedia,
  createGuide,
  deleteGuide,
  listAllGuides,
  listCenterUploadAccess,
  listGuides,
  listSharedGuides,
  platformDeleteGuide,
  platformRemoveMedia,
  setCenterUploadAccess,
  setGuideShared,
} from "@/modules/exercises/service";
import { createPatient } from "@/modules/patients/service";
import { listHomeExercises, prescribeHomeExercise } from "@/modules/sessions/home-exercises";
import type { AppError } from "@/shared/errors/app-error";
import { addMember, closeMigrator, contextFor, createOrganization, createPlatformAdmin, newEpisodeInput, newPatientInput, resetDb } from "../support/fixtures";

const err = async (p: Promise<unknown>) => (await p.then(() => null).catch((e) => e)) as AppError | null;

/** A request body that arrives in chunks, like a phone video over the network. */
function streamOf(totalBytes: number, head: Uint8Array) {
  const chunk = 1024 * 1024;
  let sent = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (sent >= totalBytes) return controller.close();
      const size = Math.min(chunk, totalBytes - sent);
      const part = new Uint8Array(size);
      if (sent === 0) part.set(head.subarray(0, Math.min(head.length, size)));
      sent += size;
      controller.enqueue(part);
    },
  });
}
const MP4_HEAD = new Uint8Array([0, 0, 0, 0x18, ...Buffer.from("ftypisom")]);
const video = (mb: number) => ({ name: "sit-stand.mp4", body: streamOf(mb * 1024 * 1024, MP4_HEAD) });

let platform: AuthContext;
let adminA: AuthContext;
let clinA: AuthContext;
let otherClinA: AuthContext;
let orgA: string;
let adminB: AuthContext;
let orgB: string;

beforeEach(async () => {
  await resetDb();
  platform = (await createPlatformAdmin()).ctx;
  const a = await createOrganization({ name: "مرکز الف", platformAdmin: platform });
  orgA = a.organizationId;
  adminA = await contextFor(a.adminUsername);
  clinA = (await addMember(adminA, orgA, "clinician")).ctx;
  otherClinA = (await addMember(adminA, orgA, "clinician")).ctx;
  const b = await createOrganization({ name: "مرکز ب", platformAdmin: platform });
  orgB = b.organizationId;
  adminB = await contextFor(b.adminUsername);
});
afterAll(closeMigrator);

describe("uploading training videos", () => {
  it("a 30 MB phone video streams to disk; a wrong type or one past the limit is refused", async () => {
    const g = await createGuide(clinA, { title: "نشستن و بلند شدن" });
    const r = await addGuideMediaStream(clinA, g.id, video(30), { caption: "نمای از کنار" });
    expect(r.kind).toBe("video");
    expect((await listGuides(clinA))[0].media).toHaveLength(1);

    const exe = { name: "x.mp4", body: streamOf(1024, new Uint8Array([77, 90, 0, 0])) };
    expect((await err(addGuideMediaStream(clinA, g.id, exe, {})))?.code).toBe("VALIDATION_ERROR");
    expect((await err(addGuideMediaStream(clinA, g.id, video(201), {})))?.code).toBe("VALIDATION_ERROR");
    expect((await listGuides(clinA))[0].media).toHaveLength(1);
  });

  it("in pieces: a resent piece counts once, a gap is reported, only the uploader continues, the file is checked at the end", async () => {
    const g = await createGuide(clinA, { title: "بالا رفتن از پله" });
    const bytes = new Uint8Array(5 * 1024 * 1024);
    bytes.set(MP4_HEAD);
    const { uploadId, chunkSize } = await startGuideUpload(clinA, g.id, { name: "stairs.mp4", size: bytes.length, caption: "از روبه‌رو" });
    expect((await err(startGuideUpload(clinA, g.id, { name: "huge.mp4", size: 300 * 1024 * 1024 })))?.code).toBe("VALIDATION_ERROR");

    const piece = (from: number) => bytes.subarray(from, Math.min(from + chunkSize, bytes.length));
    expect((await appendUploadChunk(clinA, uploadId, 0, piece(0))).received).toBe(chunkSize);
    // The reply was lost and the phone sends the same piece again.
    expect((await appendUploadChunk(clinA, uploadId, 0, piece(0))).received).toBe(chunkSize);
    // A piece past a gap is refused with what the server has.
    const gap = await err(appendUploadChunk(clinA, uploadId, chunkSize * 2, piece(chunkSize * 2)));
    expect(gap?.code).toBe("CONFLICT");
    expect((gap?.details as { received?: number }).received).toBe(chunkSize);
    // Someone else cannot see or continue it.
    expect((await err(getUploadProgress(otherClinA, uploadId)))?.code).toBe("NOT_FOUND");
    expect((await err(completeGuideUpload(clinA, uploadId)))?.code).toBe("BUSINESS_RULE");

    for (let at = chunkSize; at < bytes.length; at += chunkSize) await appendUploadChunk(clinA, uploadId, at, piece(at));
    expect(await getUploadProgress(clinA, uploadId)).toEqual({ received: bytes.length, size: bytes.length });
    expect((await completeGuideUpload(clinA, uploadId)).kind).toBe("video");
    const [listed] = await listGuides(clinA);
    expect(listed.media.map((m) => m.caption)).toEqual(["از روبه‌رو"]);
    expect((await err(getUploadProgress(clinA, uploadId)))?.code).toBe("NOT_FOUND");

    // The phone reported one size and gave a little less: what arrived is kept.
    const short = await startGuideUpload(clinA, g.id, { name: "inshot.mp4", size: 3000 });
    await appendUploadChunk(clinA, short.uploadId, 0, bytes.subarray(0, 2500));
    expect((await err(completeGuideUpload(clinA, short.uploadId)))?.code).toBe("BUSINESS_RULE");
    expect((await completeGuideUpload(clinA, short.uploadId, { size: 2500 })).kind).toBe("video");
    expect((await listGuides(clinA))[0].media).toHaveLength(2);

    // Not a video or photo: refused when complete, nothing kept.
    const junk = new Uint8Array(1024).fill(7);
    const bad = await startGuideUpload(clinA, g.id, { name: "x.mp4", size: junk.length });
    await appendUploadChunk(clinA, bad.uploadId, 0, junk);
    expect((await err(completeGuideUpload(clinA, bad.uploadId)))?.code).toBe("VALIDATION_ERROR");
    expect((await listGuides(clinA))[0].media).toHaveLength(2);
  });

  it("the platform admin decides which centers may upload", async () => {
    const g = await createGuide(clinA, { title: "راه رفتن" });
    expect(await canUploadMedia(clinA)).toBe(true);
    expect((await err(setCenterUploadAccess(adminA, orgA, false)))?.code).toBe("FORBIDDEN");
    await setCenterUploadAccess(platform, orgA, false);
    expect(await canUploadMedia(clinA)).toBe(false);
    expect((await err(addGuideMediaStream(clinA, g.id, video(1), {})))?.code).toBe("FORBIDDEN");
    expect((await listCenterUploadAccess(platform)).find((c) => c.id === orgA)?.allowed).toBe(false);
    await setCenterUploadAccess(platform, orgA, true);
    expect((await addGuideMediaStream(clinA, g.id, video(1), {})).kind).toBe("video");
  });
});

describe("deleting a guide", () => {
  it("whoever made it or the center admin deletes it; the prescription stays without the guide", async () => {
    const g = await createGuide(clinA, { title: "پل زدن" });
    await addGuideMediaStream(clinA, g.id, video(1), {});
    const patient = await createPatient(clinA, newPatientInput());
    const episodeId = (await createEpisode(clinA, patient.id, newEpisodeInput())).id;
    await prescribeHomeExercise(clinA, episodeId, { exerciseName: "پل زدن", repetitions: "10", guideId: g.id });

    expect((await err(deleteGuide(otherClinA, g.id)))?.code).toBe("FORBIDDEN");
    await deleteGuide(clinA, g.id);
    expect(await listGuides(clinA)).toHaveLength(0);
    const [rx] = await listHomeExercises(clinA, episodeId);
    expect(rx.exerciseName).toBe("پل زدن");
    expect(rx.guideTitle ?? null).toBeNull();

    const other = await createGuide(otherClinA, { title: "کشش" });
    await deleteGuide(adminA, other.id);
    expect(await listGuides(adminA)).toHaveLength(0);
  });
});

describe("sharing between centers", () => {
  it("only the center admin shares; another center adds a copy that keeps playing after the original goes", async () => {
    const g = await createGuide(clinA, { title: "تعادل روی بالشتک" });
    await addGuideMediaStream(clinA, g.id, video(2), {});

    expect(await listSharedGuides(adminB)).toHaveLength(0);
    expect((await err(setGuideShared(clinA, g.id, true)))?.code).toBe("FORBIDDEN");
    await setGuideShared(adminA, g.id, true);

    const shared = await listSharedGuides(adminB);
    expect(shared.map((s) => [s.title, s.centerName, s.adopted, s.media.length])).toEqual([["تعادل روی بالشتک", "مرکز الف", false, 1]]);
    expect(await listSharedGuides(adminA)).toHaveLength(0); // its own center does not see it there

    const copy = await adoptGuide(adminB, g.id);
    expect((await err(adoptGuide(adminB, g.id)))?.code).toBe("CONFLICT");
    expect((await listSharedGuides(adminB))[0].adopted).toBe(true);
    const mine = await listGuides(adminB);
    expect(mine.map((x) => [x.id, x.sourceCenter, x.media.length])).toEqual([[copy.id, "مرکز الف", 1]]);
    // A copy is not shared again.
    expect((await err(setGuideShared(adminB, copy.id, true)))?.code).toBe("BUSINESS_RULE");

    // The original center deletes its guide: the copy keeps its text and its video.
    await deleteGuide(adminA, g.id);
    const after = await listGuides(adminB);
    expect(after[0].media).toHaveLength(1);
    expect(after[0].sourceCenter).toBeNull();
  });
});

describe("the platform admin", () => {
  it("sees every center's guides, removes a file everywhere, and deletes a guide", async () => {
    const g = await createGuide(clinA, { title: "شنا در تردمیل" });
    await addGuideMediaStream(clinA, g.id, video(1), {});
    await setGuideShared(adminA, g.id, true);
    await adoptGuide(adminB, g.id);

    expect((await err(listAllGuides(adminA)))?.code).toBe("FORBIDDEN");
    const all = await listAllGuides(platform);
    expect(all.items.map((x) => [x.title, x.centerName, x.copies, x.media.length])).toEqual([["شنا در تردمیل", "مرکز الف", 1, 1]]);

    await platformRemoveMedia(platform, all.items[0].media[0].fileId, { reason: "محتوای نامناسب" });
    expect((await listGuides(adminA))[0].media).toHaveLength(0);
    expect((await listGuides(adminB))[0].media).toHaveLength(0);

    await platformDeleteGuide(platform, g.id, {});
    expect(await listGuides(adminA)).toHaveLength(0);
    expect((await listGuides(adminB)).map((x) => x.title)).toEqual(["شنا در تردمیل"]); // the copy's text stays
    expect(orgB).toBeTruthy();
  });
});
