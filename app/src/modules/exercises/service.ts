import "server-only";
import { createHash, createHmac, randomUUID } from "node:crypto";
import { and, asc, count, desc, eq, gte, ilike, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import { auditFromCtx, recordAudit } from "@/modules/audit/service";
import { can, canAccessFacility, requireOrg, requirePermission, type AuthContext, type OrgContext } from "@/modules/auth/context";
import {
  discardExerciseMedia,
  EXERCISE_MEDIA_MAX_BYTES,
  exerciseMediaTooLarge,
  exerciseMediaUrl,
  storeExerciseMedia,
  storeExerciseMediaFromIncoming,
  storeExerciseMediaStream,
  type Upload,
} from "@/modules/files/service";
import { env } from "@/shared/config/env";
import { isUniqueViolation } from "@/shared/db/errors";
import { getDb, type Executor } from "@/shared/db/client";
import {
  exerciseGuideMedia,
  exerciseGuides,
  files,
  homeExercisePrescriptions,
  organizations,
  ownerProgramLinks,
  patients,
  rehabilitationEpisodes,
  treatmentSessions,
  users,
} from "@/shared/db/schema";
import { utcToZoned } from "@/shared/dates/zoned";
import { errors } from "@/shared/errors/app-error";
import { appendIncoming, dropIncoming, pruneIncoming, readIncoming, removeBytes, startIncoming } from "@/shared/storage/local";
import { faText, optionalFaText, optionalLongText, parseInput, toLatinDigits } from "@/shared/validation/text";

// «فیلم‌های آموزشی» and the owner's program link (owner's request, 1 آبان 1405): the center
// admin or a therapist records how each home exercise is done — text, videos, photos — and the
// owner opens the episode's program from a link, without an account.

const MAX_MEDIA_PER_GUIDE = 10;
/** Media links on the owner's page stay valid for a visit, not forever. */
const OWNER_MEDIA_TTL = 3 * 60 * 60;

export const guideInput = z.object({
  title: faText(200),
  description: optionalLongText(5000),
});

const mediaCaption = z.object({ caption: optionalFaText(300) });

function canSeeLibrary(c: OrgContext) {
  if (!can(c, "exercise_library.manage") && !can(c, "home_exercise.manage")) throw errors.forbidden();
}

async function loadGuide(tx: Executor, c: OrgContext, guideId: string) {
  const id = parseInput(z.uuid(), guideId);
  const [g] = await tx
    .select()
    .from(exerciseGuides)
    .where(and(eq(exerciseGuides.id, id), eq(exerciseGuides.organizationId, c.organizationId)));
  if (!g) throw errors.notFound();
  return g;
}

type MediaRow = { id: string; guideId: string; fileId: string; kind: string; caption: string | null; mimeType: string };

async function mediaOf(db: Executor, organizationId: string, guideIds: string[]): Promise<MediaRow[]> {
  if (!guideIds.length) return [];
  return db
    .select({
      id: exerciseGuideMedia.id,
      guideId: exerciseGuideMedia.guideId,
      fileId: exerciseGuideMedia.fileId,
      kind: exerciseGuideMedia.kind,
      caption: exerciseGuideMedia.caption,
      mimeType: files.mimeType,
    })
    .from(exerciseGuideMedia)
    .innerJoin(files, and(eq(files.id, exerciseGuideMedia.fileId), isNull(files.deletedAt)))
    .where(and(eq(exerciseGuideMedia.organizationId, organizationId), inArray(exerciseGuideMedia.guideId, guideIds)))
    .orderBy(asc(exerciseGuideMedia.sortOrder), asc(exerciseGuideMedia.createdAt));
}

/** The center's guides with their media (signed links for this viewer). Archived ones only on request. */
export async function listGuides(ctx: AuthContext, options: { includeArchived?: boolean } = {}) {
  const c = requireOrg(ctx);
  canSeeLibrary(c);
  const db = getDb();
  const author = alias(users, "author");
  const guides = await db
    .select({
      id: exerciseGuides.id,
      title: exerciseGuides.title,
      description: exerciseGuides.description,
      status: exerciseGuides.status,
      shared: exerciseGuides.shared,
      sourceGuideId: exerciseGuides.sourceGuideId,
      createdBy: exerciseGuides.createdBy,
      updatedAt: exerciseGuides.updatedAt,
      authorName: author.fullName,
      sourceCenter: sql<
        string | null
      >`(select o.name from exercise_guides s join organizations o on o.id = s.organization_id where s.id = ${exerciseGuides.sourceGuideId})`,
    })
    .from(exerciseGuides)
    .leftJoin(author, eq(author.id, exerciseGuides.createdBy))
    .where(and(eq(exerciseGuides.organizationId, c.organizationId), options.includeArchived ? undefined : eq(exerciseGuides.status, "active")))
    .orderBy(asc(exerciseGuides.status), asc(exerciseGuides.title));
  const media = await mediaOf(
    db,
    c.organizationId,
    guides.map((g) => g.id),
  );
  return guides.map((g) => ({
    ...g,
    media: media.filter((m) => m.guideId === g.id).map((m) => ({ ...m, url: exerciseMediaUrl(m.fileId, c.userId) })),
  }));
}

export async function createGuide(ctx: AuthContext, raw: unknown) {
  const c = requireOrg(ctx, "exercise_library.manage");
  const input = parseInput(guideInput, raw);
  return getDb().transaction(async (tx) => {
    const [row] = await tx
      .insert(exerciseGuides)
      .values({ ...input, organizationId: c.organizationId, createdBy: c.userId, updatedBy: c.userId })
      .returning({ id: exerciseGuides.id });
    await recordAudit(tx, { ...auditFromCtx(c), action: "exercise_guide.create", entityType: "exercise_guide", entityId: row.id });
    return row;
  });
}

export async function updateGuide(ctx: AuthContext, guideId: string, raw: unknown) {
  const c = requireOrg(ctx, "exercise_library.manage");
  const input = parseInput(guideInput, raw);
  await getDb().transaction(async (tx) => {
    const g = await loadGuide(tx, c, guideId);
    await tx
      .update(exerciseGuides)
      .set({ ...input, updatedAt: new Date(), updatedBy: c.userId })
      .where(eq(exerciseGuides.id, g.id));
    await recordAudit(tx, { ...auditFromCtx(c), action: "exercise_guide.update", entityType: "exercise_guide", entityId: g.id });
  });
}

/** Archived guides leave the picker; exercises already prescribed with them keep showing them. */
export async function setGuideStatus(ctx: AuthContext, guideId: string, status: "active" | "archived") {
  const c = requireOrg(ctx, "exercise_library.manage");
  await getDb().transaction(async (tx) => {
    const g = await loadGuide(tx, c, guideId);
    await tx.update(exerciseGuides).set({ status, updatedAt: new Date(), updatedBy: c.userId }).where(eq(exerciseGuides.id, g.id));
    await recordAudit(tx, {
      ...auditFromCtx(c),
      action: `exercise_guide.${status === "archived" ? "archive" : "restore"}`,
      entityType: "exercise_guide",
      entityId: g.id,
    });
  });
}

/** The platform admin decides which centers may upload training media (owner, 12 آبان ۱۴۰۵). */
async function assertUploadAllowed(db: Executor, organizationId: string) {
  const [o] = await db.select({ allowed: organizations.exerciseUploadAllowed }).from(organizations).where(eq(organizations.id, organizationId));
  if (!o?.allowed) throw errors.forbidden("بارگذاری فیلم و عکس برای این مرکز فعال نیست. برای فعال‌شدن با مدیر سامانه تماس بگیرید.");
}

/** May this user upload training media in the active center (permission, and the platform's say)? */
export async function canUploadMedia(ctx: AuthContext) {
  if (!ctx.organizationId || !can(ctx, "exercise_library.manage")) return false;
  const [o] = await getDb().select({ allowed: organizations.exerciseUploadAllowed }).from(organizations).where(eq(organizations.id, ctx.organizationId));
  return Boolean(o?.allowed);
}

/** Streams a large training video straight to disk (the upload API route), with the same rules. */
export async function addGuideMediaStream(ctx: AuthContext, guideId: string, upload: { name: string; body: ReadableStream<Uint8Array> }, raw: unknown) {
  const c = requireOrg(ctx, "exercise_library.manage");
  const { caption } = parseInput(mediaCaption, raw ?? {});
  const db = getDb();
  await assertUploadAllowed(db, c.organizationId);
  const g = await loadGuide(db, c, guideId);
  const [{ n }] = await db
    .select({ n: count() })
    .from(exerciseGuideMedia)
    .where(and(eq(exerciseGuideMedia.organizationId, c.organizationId), eq(exerciseGuideMedia.guideId, g.id)));
  if (n >= MAX_MEDIA_PER_GUIDE) throw errors.businessRule("TOO_MANY_MEDIA", `هر تمرین حداکثر ${MAX_MEDIA_PER_GUIDE} فیلم یا عکس دارد.`);
  return storeExerciseMediaStream(c, c.organizationId, upload, async (tx, fileId, kind) => {
    await tx.insert(exerciseGuideMedia).values({ organizationId: c.organizationId, guideId: g.id, fileId, kind, caption, sortOrder: n, createdBy: c.userId });
    await tx.update(exerciseGuides).set({ updatedAt: new Date(), updatedBy: c.userId }).where(eq(exerciseGuides.id, g.id));
  });
}

// Uploads in pieces (owner, 12 آبان ۱۴۰۵): phones on mobile data lose the connection during a long
// upload, so the browser sends the file in small chunks and retries only the chunk that failed.

/** Size of each piece the browser sends. */
export const UPLOAD_CHUNK_BYTES = 2 * 1024 * 1024;

type IncomingMeta = { userId: string; organizationId: string; guideId: string; name: string; size: number; caption: string | null };

export const startUploadInput = z.object({
  name: z.string().trim().min(1).max(300),
  size: z.coerce.number().int().positive(),
  caption: optionalFaText(300),
});

export async function startGuideUpload(ctx: AuthContext, guideId: string, raw: unknown) {
  const c = requireOrg(ctx, "exercise_library.manage");
  const input = parseInput(startUploadInput, raw);
  if (input.size > EXERCISE_MEDIA_MAX_BYTES) throw exerciseMediaTooLarge();
  const db = getDb();
  await assertUploadAllowed(db, c.organizationId);
  const g = await loadGuide(db, c, guideId);
  const [{ n }] = await db
    .select({ n: count() })
    .from(exerciseGuideMedia)
    .where(and(eq(exerciseGuideMedia.organizationId, c.organizationId), eq(exerciseGuideMedia.guideId, g.id)));
  if (n >= MAX_MEDIA_PER_GUIDE) throw errors.businessRule("TOO_MANY_MEDIA", `هر تمرین حداکثر ${MAX_MEDIA_PER_GUIDE} فیلم یا عکس دارد.`);
  await pruneIncoming();
  const meta: IncomingMeta = { userId: c.userId, organizationId: c.organizationId, guideId: g.id, name: input.name, size: input.size, caption: input.caption };
  const uploadId = await startIncoming(meta);
  return { uploadId, chunkSize: UPLOAD_CHUNK_BYTES, received: 0 };
}

async function ownUpload(ctx: AuthContext, uploadId: string) {
  const c = requireOrg(ctx, "exercise_library.manage");
  const found = await readIncoming<IncomingMeta>(uploadId);
  if (!found || found.meta.userId !== c.userId || found.meta.organizationId !== c.organizationId) throw errors.notFound();
  return { c, ...found };
}

/** How much of an upload the server already has (to resume after a lost connection). */
export async function getUploadProgress(ctx: AuthContext, uploadId: string) {
  const { received, meta } = await ownUpload(ctx, uploadId);
  return { received, size: meta.size };
}

/** Stores one piece at `offset`; a piece sent twice is accepted once. */
export async function appendUploadChunk(ctx: AuthContext, uploadId: string, offset: unknown, bytes: Uint8Array) {
  await ownUpload(ctx, uploadId);
  const at = parseInput(z.coerce.number().int().min(0), offset);
  if (bytes.byteLength === 0 || bytes.byteLength > UPLOAD_CHUNK_BYTES * 2)
    throw errors.validation([{ field: "file", rule: "chunk" }], "تکه‌ی فایل معتبر نیست.");
  // The size a phone reports for a gallery file is not always what it then reads: only the limit counts.
  if (at + bytes.byteLength > EXERCISE_MEDIA_MAX_BYTES) throw exerciseMediaTooLarge();
  const received = await appendIncoming(uploadId, at, bytes);
  if (received < 0) {
    const now = await readIncoming<IncomingMeta>(uploadId);
    throw errors.conflict("UPLOAD_OFFSET", "ترتیب تکه‌های فایل به هم خورد؛ از جای درست ادامه می‌دهیم.", { received: now?.received ?? 0 });
  }
  return { received };
}

/**
 * All pieces are in: checks the file's real type, records it and adds it to the guide. `size` is
 * what the browser actually read (it may differ from the size the phone reported at the start).
 */
export async function completeGuideUpload(ctx: AuthContext, uploadId: string, raw: unknown = {}) {
  const { c, meta, received } = await ownUpload(ctx, uploadId);
  const { size } = parseInput(z.object({ size: z.coerce.number().int().positive().optional() }), raw ?? {});
  if (received !== (size ?? meta.size)) throw errors.businessRule("UPLOAD_INCOMPLETE", "همه‌ی فایل به سرور نرسیده است؛ بارگذاری را ادامه دهید.");
  const db = getDb();
  try {
    await assertUploadAllowed(db, c.organizationId);
    const g = await loadGuide(db, c, meta.guideId);
    const [{ n }] = await db
      .select({ n: count() })
      .from(exerciseGuideMedia)
      .where(and(eq(exerciseGuideMedia.organizationId, c.organizationId), eq(exerciseGuideMedia.guideId, g.id)));
    if (n >= MAX_MEDIA_PER_GUIDE) throw errors.businessRule("TOO_MANY_MEDIA", `هر تمرین حداکثر ${MAX_MEDIA_PER_GUIDE} فیلم یا عکس دارد.`);
    return await storeExerciseMediaFromIncoming(c, c.organizationId, uploadId, meta.name, async (tx, fileId, kind) => {
      await tx
        .insert(exerciseGuideMedia)
        .values({ organizationId: c.organizationId, guideId: g.id, fileId, kind, caption: meta.caption, sortOrder: n, createdBy: c.userId });
      await tx.update(exerciseGuides).set({ updatedAt: new Date(), updatedBy: c.userId }).where(eq(exerciseGuides.id, g.id));
    });
  } finally {
    await dropIncoming(uploadId);
  }
}

export async function cancelUpload(ctx: AuthContext, uploadId: string) {
  await ownUpload(ctx, uploadId);
  await dropIncoming(uploadId);
}

export async function addGuideMedia(ctx: AuthContext, guideId: string, upload: Upload, raw: unknown) {
  const c = requireOrg(ctx, "exercise_library.manage");
  const { caption } = parseInput(mediaCaption, raw ?? {});
  const db = getDb();
  await assertUploadAllowed(db, c.organizationId);
  const g = await loadGuide(db, c, guideId);
  const [{ n }] = await db
    .select({ n: count() })
    .from(exerciseGuideMedia)
    .where(and(eq(exerciseGuideMedia.organizationId, c.organizationId), eq(exerciseGuideMedia.guideId, g.id)));
  if (n >= MAX_MEDIA_PER_GUIDE) throw errors.businessRule("TOO_MANY_MEDIA", `هر تمرین حداکثر ${MAX_MEDIA_PER_GUIDE} فیلم یا عکس دارد.`);
  return storeExerciseMedia(c, c.organizationId, upload, async (tx, fileId, kind) => {
    await tx.insert(exerciseGuideMedia).values({ organizationId: c.organizationId, guideId: g.id, fileId, kind, caption, sortOrder: n, createdBy: c.userId });
    await tx.update(exerciseGuides).set({ updatedAt: new Date(), updatedBy: c.userId }).where(eq(exerciseGuides.id, g.id));
  });
}

export async function removeGuideMedia(ctx: AuthContext, mediaId: string) {
  const c = requireOrg(ctx, "exercise_library.manage");
  const id = parseInput(z.uuid(), mediaId);
  const key = await getDb().transaction(async (tx) => {
    const [m] = await tx
      .select()
      .from(exerciseGuideMedia)
      .where(and(eq(exerciseGuideMedia.id, id), eq(exerciseGuideMedia.organizationId, c.organizationId)));
    if (!m) throw errors.notFound();
    await tx.delete(exerciseGuideMedia).where(eq(exerciseGuideMedia.id, id));
    const k = await discardExerciseMedia(tx, m.fileId, c.userId);
    await recordAudit(tx, { ...auditFromCtx(c), action: "exercise_guide.media_remove", entityType: "exercise_guide", entityId: m.guideId });
    return k;
  });
  if (key) await removeBytes(key);
}

/**
 * Deletes a guide for good: its videos and photos, and its place in prescriptions (the exercise
 * stays prescribed, without the guide). Whoever made it, or the center admin, may delete it.
 */
export async function deleteGuide(ctx: AuthContext, guideId: string) {
  const c = requireOrg(ctx, "exercise_library.manage");
  const keys = await getDb().transaction(async (tx) => {
    const g = await loadGuide(tx, c, guideId);
    if (g.createdBy !== c.userId && c.roleCode !== "org_admin") throw errors.forbidden("فقط کسی که این تمرین را ساخته یا مدیر مرکز می‌تواند آن را حذف کند.");
    const keys = await dropGuide(tx, c.organizationId, g.id, c.userId);
    await recordAudit(tx, { ...auditFromCtx(c), action: "exercise_guide.delete", entityType: "exercise_guide", entityId: g.id, metadata: { title: g.title } });
    return keys;
  });
  await Promise.all(keys.map(removeBytes));
}

type Tx = Parameters<typeof discardExerciseMedia>[0];

/** Removes a guide row with its media and prescription links; returns storage keys to remove. */
async function dropGuide(tx: Tx, organizationId: string, guideId: string, by: string) {
  await tx
    .update(homeExercisePrescriptions)
    .set({ guideId: null, updatedAt: new Date(), updatedBy: by })
    .where(and(eq(homeExercisePrescriptions.organizationId, organizationId), eq(homeExercisePrescriptions.guideId, guideId)));
  const media = await tx
    .delete(exerciseGuideMedia)
    .where(and(eq(exerciseGuideMedia.organizationId, organizationId), eq(exerciseGuideMedia.guideId, guideId)))
    .returning({ fileId: exerciseGuideMedia.fileId });
  // Copies other centers added keep their own text and files; they no longer point at this one.
  await tx.update(exerciseGuides).set({ sourceGuideId: null }).where(eq(exerciseGuides.sourceGuideId, guideId));
  await tx.delete(exerciseGuides).where(eq(exerciseGuides.id, guideId));
  const keys: string[] = [];
  for (const m of media) {
    const k = await discardExerciseMedia(tx, m.fileId, by);
    if (k) keys.push(k);
  }
  return keys;
}

// ---------------------------------------------------------------------------
// Sharing between centers (owner, 12 آبان ۱۴۰۵): the center admin shows a guide to other
// centers; they may add it to their own library (a copy that plays the same files).
// ---------------------------------------------------------------------------

export async function setGuideShared(ctx: AuthContext, guideId: string, shared: boolean) {
  const c = requireOrg(ctx, "exercise_library.manage");
  if (c.roleCode !== "org_admin") throw errors.forbidden("فقط مدیر مرکز تصمیم می‌گیرد کدام فیلم‌ها به مراکز دیگر نمایش داده شوند.");
  await getDb().transaction(async (tx) => {
    const g = await loadGuide(tx, c, guideId);
    if (shared && g.sourceGuideId)
      throw errors.businessRule("NOT_OWN_GUIDE", "این تمرین از مرکز دیگری اضافه شده است؛ فقط تمرین‌های خود مرکز اشتراک‌گذاری می‌شوند.");
    await tx.update(exerciseGuides).set({ shared, updatedAt: new Date(), updatedBy: c.userId }).where(eq(exerciseGuides.id, g.id));
    await recordAudit(tx, { ...auditFromCtx(c), action: `exercise_guide.${shared ? "share" : "unshare"}`, entityType: "exercise_guide", entityId: g.id });
  });
}

async function mediaByGuide(db: Executor, guides: { id: string; organizationId: string }[]) {
  const orgs = [...new Set(guides.map((g) => g.organizationId))];
  return (
    await Promise.all(
      orgs.map((orgId) =>
        mediaOf(
          db,
          orgId,
          guides.filter((g) => g.organizationId === orgId).map((g) => g.id),
        ),
      ),
    )
  ).flat();
}

/** Active shared guides of other approved centers, with whether this center already added each. */
export async function listSharedGuides(ctx: AuthContext) {
  const c = requireOrg(ctx);
  canSeeLibrary(c);
  const db = getDb();
  const guides = await db
    .select({
      id: exerciseGuides.id,
      organizationId: exerciseGuides.organizationId,
      title: exerciseGuides.title,
      description: exerciseGuides.description,
      updatedAt: exerciseGuides.updatedAt,
      centerName: organizations.name,
      adopted: sql<boolean>`exists (select 1 from exercise_guides a where a.organization_id = ${c.organizationId} and a.source_guide_id = ${exerciseGuides.id})`,
    })
    .from(exerciseGuides)
    .innerJoin(organizations, eq(organizations.id, exerciseGuides.organizationId))
    .where(
      and(
        eq(exerciseGuides.shared, true),
        eq(exerciseGuides.status, "active"),
        ne(exerciseGuides.organizationId, c.organizationId),
        eq(organizations.approvalStatus, "approved"),
        eq(organizations.status, "active"),
      ),
    )
    .orderBy(asc(exerciseGuides.title));
  const media = await mediaByGuide(db, guides);
  return guides.map((g) => ({
    ...g,
    media: media.filter((m) => m.guideId === g.id).map((m) => ({ ...m, url: exerciseMediaUrl(m.fileId, c.userId) })),
  }));
}

/** Adds another center's shared guide to this center's library: a copy that plays the same files. */
export async function adoptGuide(ctx: AuthContext, sourceGuideId: string) {
  const c = requireOrg(ctx, "exercise_library.manage");
  const id = parseInput(z.uuid(), sourceGuideId);
  try {
    return await getDb().transaction(async (tx) => {
      const [src] = await tx
        .select({ id: exerciseGuides.id, organizationId: exerciseGuides.organizationId, title: exerciseGuides.title, description: exerciseGuides.description })
        .from(exerciseGuides)
        .innerJoin(organizations, eq(organizations.id, exerciseGuides.organizationId))
        .where(
          and(
            eq(exerciseGuides.id, id),
            eq(exerciseGuides.shared, true),
            eq(exerciseGuides.status, "active"),
            ne(exerciseGuides.organizationId, c.organizationId),
            eq(organizations.approvalStatus, "approved"),
          ),
        );
      if (!src) throw errors.notFound();
      const [copy] = await tx
        .insert(exerciseGuides)
        .values({
          organizationId: c.organizationId,
          title: src.title,
          description: src.description,
          sourceGuideId: src.id,
          createdBy: c.userId,
          updatedBy: c.userId,
        })
        .returning({ id: exerciseGuides.id });
      const media = await mediaOf(tx, src.organizationId, [src.id]);
      if (media.length) {
        await tx
          .insert(exerciseGuideMedia)
          .values(
            media.map((m, i) => ({
              organizationId: c.organizationId,
              guideId: copy.id,
              fileId: m.fileId,
              kind: m.kind,
              caption: m.caption,
              sortOrder: i,
              createdBy: c.userId,
            })),
          );
      }
      await recordAudit(tx, {
        ...auditFromCtx(c),
        action: "exercise_guide.adopt",
        entityType: "exercise_guide",
        entityId: copy.id,
        metadata: { sourceGuideId: src.id },
      });
      return copy;
    });
  } catch (e) {
    if (isUniqueViolation(e, "exercise_guides_adopted_uq")) throw errors.conflict("ALREADY_ADDED", "این تمرین قبلاً به فیلم‌های مرکز شما اضافه شده است.");
    throw e;
  }
}

// ---------------------------------------------------------------------------
// Platform admin: every center's training media, and which centers may upload
// ---------------------------------------------------------------------------

export const PLATFORM_GUIDES_PAGE_SIZE = 20;

export async function listAllGuides(ctx: AuthContext, options: { q?: unknown; page?: unknown } = {}) {
  requirePermission(ctx, "platform.exercise.manage");
  const q = typeof options.q === "string" ? toLatinDigits(options.q).trim().slice(0, 100) : "";
  const page = z.coerce
    .number()
    .int()
    .min(1)
    .max(10_000)
    .catch(1)
    .parse(options.page ?? 1);
  const like = `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
  const db = getDb();
  const author = alias(users, "author");
  // Copies added from the shared library play the same files: the original is listed once.
  const where = and(
    isNull(exerciseGuides.sourceGuideId),
    q ? or(ilike(exerciseGuides.title, like), ilike(organizations.name, like), ilike(author.fullName, like)) : undefined,
  );
  const [{ total }] = await db
    .select({ total: count() })
    .from(exerciseGuides)
    .innerJoin(organizations, eq(organizations.id, exerciseGuides.organizationId))
    .leftJoin(author, eq(author.id, exerciseGuides.createdBy))
    .where(where);
  const guides = await db
    .select({
      id: exerciseGuides.id,
      organizationId: exerciseGuides.organizationId,
      title: exerciseGuides.title,
      description: exerciseGuides.description,
      status: exerciseGuides.status,
      shared: exerciseGuides.shared,
      updatedAt: exerciseGuides.updatedAt,
      centerName: organizations.name,
      authorName: author.fullName,
      copies: sql<number>`(select count(*)::int from exercise_guides a where a.source_guide_id = ${exerciseGuides.id})`,
    })
    .from(exerciseGuides)
    .innerJoin(organizations, eq(organizations.id, exerciseGuides.organizationId))
    .leftJoin(author, eq(author.id, exerciseGuides.createdBy))
    .where(where)
    .orderBy(desc(exerciseGuides.updatedAt), desc(exerciseGuides.id))
    .limit(PLATFORM_GUIDES_PAGE_SIZE)
    .offset((page - 1) * PLATFORM_GUIDES_PAGE_SIZE);
  const media = await mediaByGuide(db, guides);
  return {
    items: guides.map((g) => ({ ...g, media: media.filter((m) => m.guideId === g.id).map((m) => ({ ...m, url: exerciseMediaUrl(m.fileId, ctx.userId) })) })),
    total,
    page,
    pages: Math.max(1, Math.ceil(total / PLATFORM_GUIDES_PAGE_SIZE)),
    q,
  };
}

const platformReason = z.object({ reason: optionalFaText(500) });

/** Removes a video or photo everywhere it plays, including copies other centers added. */
export async function platformRemoveMedia(ctx: AuthContext, fileId: string, raw: unknown) {
  requirePermission(ctx, "platform.exercise.manage");
  const id = parseInput(z.uuid(), fileId);
  const { reason } = parseInput(platformReason, raw ?? {});
  const key = await getDb().transaction(async (tx) => {
    const [f] = await tx
      .select({ organizationId: files.organizationId })
      .from(files)
      .where(and(eq(files.id, id), eq(files.purpose, "exercise_media"), isNull(files.deletedAt)));
    if (!f) throw errors.notFound();
    const rows = await tx.delete(exerciseGuideMedia).where(eq(exerciseGuideMedia.fileId, id)).returning({ guideId: exerciseGuideMedia.guideId });
    const k = await discardExerciseMedia(tx, id, ctx.userId);
    await recordAudit(tx, {
      ...auditFromCtx(ctx),
      organizationId: f.organizationId,
      action: "exercise_media.platform_remove",
      entityType: "file",
      entityId: id,
      reason: reason ?? undefined,
      metadata: { guides: String(rows.length) },
    });
    return k;
  });
  if (key) await removeBytes(key);
}

/** Deletes a center's guide with its files everywhere; copies other centers added keep only their text. */
export async function platformDeleteGuide(ctx: AuthContext, guideId: string, raw: unknown) {
  requirePermission(ctx, "platform.exercise.manage");
  const id = parseInput(z.uuid(), guideId);
  const { reason } = parseInput(platformReason, raw ?? {});
  const keys = await getDb().transaction(async (tx) => {
    const [g] = await tx
      .select({ id: exerciseGuides.id, organizationId: exerciseGuides.organizationId, title: exerciseGuides.title })
      .from(exerciseGuides)
      .where(eq(exerciseGuides.id, id));
    if (!g) throw errors.notFound();
    const fileIds = (await tx.select({ fileId: exerciseGuideMedia.fileId }).from(exerciseGuideMedia).where(eq(exerciseGuideMedia.guideId, g.id))).map(
      (r) => r.fileId,
    );
    // The same files in copies other centers added go too.
    if (fileIds.length) await tx.delete(exerciseGuideMedia).where(and(inArray(exerciseGuideMedia.fileId, fileIds), ne(exerciseGuideMedia.guideId, g.id)));
    const keys = await dropGuide(tx, g.organizationId, g.id, ctx.userId);
    await recordAudit(tx, {
      ...auditFromCtx(ctx),
      organizationId: g.organizationId,
      action: "exercise_guide.platform_delete",
      entityType: "exercise_guide",
      entityId: g.id,
      reason: reason ?? undefined,
      metadata: { title: g.title },
    });
    return keys;
  });
  await Promise.all(keys.map(removeBytes));
}

/** The platform admin stops (or allows again) showing a guide to other centers. */
export async function platformSetShared(ctx: AuthContext, guideId: string, shared: boolean) {
  requirePermission(ctx, "platform.exercise.manage");
  const id = parseInput(z.uuid(), guideId);
  await getDb().transaction(async (tx) => {
    const [g] = await tx
      .update(exerciseGuides)
      .set({ shared, updatedAt: new Date() })
      .where(eq(exerciseGuides.id, id))
      .returning({ organizationId: exerciseGuides.organizationId });
    if (!g) throw errors.notFound();
    await recordAudit(tx, {
      ...auditFromCtx(ctx),
      organizationId: g.organizationId,
      action: `exercise_guide.platform_${shared ? "share" : "unshare"}`,
      entityType: "exercise_guide",
      entityId: id,
    });
  });
}

/** Physiotherapy centers and whether each may upload training media. */
export async function listCenterUploadAccess(ctx: AuthContext) {
  requirePermission(ctx, "platform.exercise.manage");
  return getDb()
    .select({
      id: organizations.id,
      name: organizations.name,
      city: organizations.city,
      allowed: organizations.exerciseUploadAllowed,
      approvalStatus: organizations.approvalStatus,
      videos: sql<number>`(select count(*)::int from exercise_guide_media m where m.organization_id = ${organizations.id} and m.kind = 'video')`,
    })
    .from(organizations)
    .where(and(eq(organizations.acceptsReferrals, true), ne(organizations.approvalStatus, "rejected")))
    .orderBy(asc(organizations.name));
}

export async function setCenterUploadAccess(ctx: AuthContext, organizationId: string, allowed: boolean) {
  requirePermission(ctx, "platform.exercise.manage");
  const id = parseInput(z.uuid(), organizationId);
  await getDb().transaction(async (tx) => {
    const rows = await tx
      .update(organizations)
      .set({ exerciseUploadAllowed: allowed, updatedAt: new Date(), updatedBy: ctx.userId })
      .where(eq(organizations.id, id))
      .returning({ id: organizations.id });
    if (!rows.length) throw errors.notFound();
    await recordAudit(tx, {
      ...auditFromCtx(ctx),
      organizationId: id,
      action: `organization.exercise_upload_${allowed ? "allow" : "block"}`,
      entityType: "organization",
      entityId: id,
    });
  });
}

// ---------------------------------------------------------------------------
// The owner's program link (/h/<token>)
// ---------------------------------------------------------------------------

/** Deterministic, unguessable token of a link (HMAC of its id); only its hash is stored. */
const tokenFor = (linkId: string) => createHmac("sha256", env().FILE_URL_SECRET).update(`owner-program:${linkId}`).digest("base64url");
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
export const ownerProgramUrl = (linkId: string) => `${env().APP_ORIGIN}/h/${tokenFor(linkId)}`;

async function episodeOf(tx: Executor, c: OrgContext, episodeId: string) {
  const id = parseInput(z.uuid(), episodeId);
  const [e] = await tx
    .select({ id: rehabilitationEpisodes.id, facilityId: rehabilitationEpisodes.facilityId, status: rehabilitationEpisodes.status })
    .from(rehabilitationEpisodes)
    .where(and(eq(rehabilitationEpisodes.id, id), eq(rehabilitationEpisodes.organizationId, c.organizationId)));
  if (!e || !canAccessFacility(c, e.facilityId)) throw errors.notFound();
  return e;
}

export async function getOwnerLink(ctx: AuthContext, episodeId: string) {
  const c = requireOrg(ctx, "episode.read");
  const db = getDb();
  const e = await episodeOf(db, c, episodeId);
  const [link] = await db
    .select({ id: ownerProgramLinks.id, createdAt: ownerProgramLinks.createdAt, lastOpenedAt: ownerProgramLinks.lastOpenedAt })
    .from(ownerProgramLinks)
    .where(and(eq(ownerProgramLinks.organizationId, c.organizationId), eq(ownerProgramLinks.episodeId, e.id), isNull(ownerProgramLinks.revokedAt)));
  return link ? { ...link, url: ownerProgramUrl(link.id) } : null;
}

/** Makes a new link (the previous one stops working). */
export async function createOwnerLink(ctx: AuthContext, episodeId: string) {
  const c = requireOrg(ctx, "home_exercise.manage");
  return getDb().transaction(async (tx) => {
    const e = await episodeOf(tx, c, episodeId);
    if (e.status === "discharged") throw errors.businessRule("EPISODE_DISCHARGED", "برای دوره‌ی ترخیص‌شده لینک تازه ساخته نمی‌شود.");
    await tx
      .update(ownerProgramLinks)
      .set({ revokedAt: new Date(), revokedBy: c.userId })
      .where(and(eq(ownerProgramLinks.organizationId, c.organizationId), eq(ownerProgramLinks.episodeId, e.id), isNull(ownerProgramLinks.revokedAt)));
    const id = randomUUID();
    const [row] = await tx
      .insert(ownerProgramLinks)
      .values({ id, organizationId: c.organizationId, episodeId: e.id, tokenHash: hashToken(tokenFor(id)), createdBy: c.userId })
      .returning({ id: ownerProgramLinks.id });
    await recordAudit(tx, { ...auditFromCtx(c), action: "owner_link.create", entityType: "episode", entityId: e.id });
    return { id: row.id, url: ownerProgramUrl(row.id) };
  });
}

export async function revokeOwnerLink(ctx: AuthContext, episodeId: string) {
  const c = requireOrg(ctx, "home_exercise.manage");
  await getDb().transaction(async (tx) => {
    const e = await episodeOf(tx, c, episodeId);
    const rows = await tx
      .update(ownerProgramLinks)
      .set({ revokedAt: new Date(), revokedBy: c.userId })
      .where(and(eq(ownerProgramLinks.organizationId, c.organizationId), eq(ownerProgramLinks.episodeId, e.id), isNull(ownerProgramLinks.revokedAt)))
      .returning({ id: ownerProgramLinks.id });
    if (!rows.length) throw errors.notFound();
    await recordAudit(tx, { ...auditFromCtx(c), action: "owner_link.revoke", entityType: "episode", entityId: e.id });
  });
}

/**
 * The owner's page: the pet's active home exercises with the center's guide (text, videos,
 * photos) and upcoming appointments. Nothing clinical beyond that; null for an unknown or
 * revoked token.
 */
export async function loadOwnerProgram(token: string) {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return null;
  const db = getDb();
  const [link] = await db
    .select({ id: ownerProgramLinks.id, organizationId: ownerProgramLinks.organizationId, episodeId: ownerProgramLinks.episodeId })
    .from(ownerProgramLinks)
    .where(and(eq(ownerProgramLinks.tokenHash, hashToken(token)), isNull(ownerProgramLinks.revokedAt)));
  if (!link) return null;
  const [info] = await db
    .select({
      orgName: organizations.name,
      orgPhone: organizations.phone,
      tz: organizations.timezone,
      petName: patients.name,
      status: rehabilitationEpisodes.status,
    })
    .from(rehabilitationEpisodes)
    .innerJoin(patients, eq(patients.id, rehabilitationEpisodes.patientId))
    .innerJoin(organizations, eq(organizations.id, rehabilitationEpisodes.organizationId))
    .where(eq(rehabilitationEpisodes.id, link.episodeId));
  if (!info) return null;
  const exercises = await db
    .select({
      id: homeExercisePrescriptions.id,
      name: homeExercisePrescriptions.exerciseName,
      instructions: homeExercisePrescriptions.instructions,
      sets: homeExercisePrescriptions.sets,
      repetitions: homeExercisePrescriptions.repetitions,
      durationMinutes: homeExercisePrescriptions.durationMinutes,
      timesPerDay: homeExercisePrescriptions.timesPerDay,
      sessionsCount: homeExercisePrescriptions.sessionsCount,
      startDate: homeExercisePrescriptions.startDate,
      endDate: homeExercisePrescriptions.endDate,
      guideId: homeExercisePrescriptions.guideId,
      guideTitle: exerciseGuides.title,
      guideDescription: exerciseGuides.description,
    })
    .from(homeExercisePrescriptions)
    .leftJoin(exerciseGuides, eq(exerciseGuides.id, homeExercisePrescriptions.guideId))
    .where(
      and(
        eq(homeExercisePrescriptions.organizationId, link.organizationId),
        eq(homeExercisePrescriptions.episodeId, link.episodeId),
        eq(homeExercisePrescriptions.status, "active"),
      ),
    )
    .orderBy(desc(homeExercisePrescriptions.startDate));
  const media = await mediaOf(
    db,
    link.organizationId,
    exercises.map((x) => x.guideId).filter((g): g is string => Boolean(g)),
  );
  const therapist = alias(users, "therapist");
  const upcoming = await db
    .select({ start: treatmentSessions.scheduledStart, end: treatmentSessions.scheduledEnd, therapistName: therapist.fullName })
    .from(treatmentSessions)
    .innerJoin(therapist, eq(therapist.id, treatmentSessions.therapistId))
    .where(
      and(
        eq(treatmentSessions.organizationId, link.organizationId),
        eq(treatmentSessions.episodeId, link.episodeId),
        eq(treatmentSessions.status, "scheduled"),
        gte(treatmentSessions.scheduledStart, new Date()),
      ),
    )
    .orderBy(asc(treatmentSessions.scheduledStart))
    .limit(6);
  await db.update(ownerProgramLinks).set({ lastOpenedAt: new Date() }).where(eq(ownerProgramLinks.id, link.id));
  const tz = info.tz ?? "Asia/Tehran";
  return {
    centerName: info.orgName,
    centerPhone: info.orgPhone,
    petName: info.petName,
    discharged: info.status === "discharged",
    exercises: exercises.map((x) => ({
      ...x,
      media: media
        .filter((m) => m.guideId === x.guideId)
        .map((m) => ({ id: m.id, kind: m.kind, caption: m.caption, mimeType: m.mimeType, url: exerciseMediaUrl(m.fileId, link.id, OWNER_MEDIA_TTL) })),
    })),
    upcoming: upcoming.map((u) => {
      const s = utcToZoned(u.start, tz);
      return { date: s.dateIso, start: s.time, end: utcToZoned(u.end, tz).time, therapistName: u.therapistName };
    }),
  };
}
