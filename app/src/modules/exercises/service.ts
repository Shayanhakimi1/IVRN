import "server-only";
import { createHash, createHmac, randomUUID } from "node:crypto";
import { and, asc, count, desc, eq, gte, inArray, isNull } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import { auditFromCtx, recordAudit } from "@/modules/audit/service";
import { can, canAccessFacility, requireOrg, type AuthContext, type OrgContext } from "@/modules/auth/context";
import { discardExerciseMedia, exerciseMediaUrl, storeExerciseMedia, type Upload } from "@/modules/files/service";
import { env } from "@/shared/config/env";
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
import { removeBytes } from "@/shared/storage/local";
import { faText, optionalFaText, optionalLongText, parseInput } from "@/shared/validation/text";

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
  const [g] = await tx.select().from(exerciseGuides).where(and(eq(exerciseGuides.id, id), eq(exerciseGuides.organizationId, c.organizationId)));
  if (!g) throw errors.notFound();
  return g;
}

type MediaRow = { id: string; guideId: string; fileId: string; kind: string; caption: string | null; mimeType: string };

async function mediaOf(db: Executor, organizationId: string, guideIds: string[]): Promise<MediaRow[]> {
  if (!guideIds.length) return [];
  return db
    .select({ id: exerciseGuideMedia.id, guideId: exerciseGuideMedia.guideId, fileId: exerciseGuideMedia.fileId, kind: exerciseGuideMedia.kind, caption: exerciseGuideMedia.caption, mimeType: files.mimeType })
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
    .select({ id: exerciseGuides.id, title: exerciseGuides.title, description: exerciseGuides.description, status: exerciseGuides.status, updatedAt: exerciseGuides.updatedAt, authorName: author.fullName })
    .from(exerciseGuides)
    .leftJoin(author, eq(author.id, exerciseGuides.createdBy))
    .where(and(eq(exerciseGuides.organizationId, c.organizationId), options.includeArchived ? undefined : eq(exerciseGuides.status, "active")))
    .orderBy(asc(exerciseGuides.status), asc(exerciseGuides.title));
  const media = await mediaOf(db, c.organizationId, guides.map((g) => g.id));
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
    await tx.update(exerciseGuides).set({ ...input, updatedAt: new Date(), updatedBy: c.userId }).where(eq(exerciseGuides.id, g.id));
    await recordAudit(tx, { ...auditFromCtx(c), action: "exercise_guide.update", entityType: "exercise_guide", entityId: g.id });
  });
}

/** Archived guides leave the picker; exercises already prescribed with them keep showing them. */
export async function setGuideStatus(ctx: AuthContext, guideId: string, status: "active" | "archived") {
  const c = requireOrg(ctx, "exercise_library.manage");
  await getDb().transaction(async (tx) => {
    const g = await loadGuide(tx, c, guideId);
    await tx.update(exerciseGuides).set({ status, updatedAt: new Date(), updatedBy: c.userId }).where(eq(exerciseGuides.id, g.id));
    await recordAudit(tx, { ...auditFromCtx(c), action: `exercise_guide.${status === "archived" ? "archive" : "restore"}`, entityType: "exercise_guide", entityId: g.id });
  });
}

export async function addGuideMedia(ctx: AuthContext, guideId: string, upload: Upload, raw: unknown) {
  const c = requireOrg(ctx, "exercise_library.manage");
  const { caption } = parseInput(mediaCaption, raw ?? {});
  const db = getDb();
  const g = await loadGuide(db, c, guideId);
  const [{ n }] = await db.select({ n: count() }).from(exerciseGuideMedia).where(and(eq(exerciseGuideMedia.organizationId, c.organizationId), eq(exerciseGuideMedia.guideId, g.id)));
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
    const [m] = await tx.select().from(exerciseGuideMedia).where(and(eq(exerciseGuideMedia.id, id), eq(exerciseGuideMedia.organizationId, c.organizationId)));
    if (!m) throw errors.notFound();
    await tx.delete(exerciseGuideMedia).where(eq(exerciseGuideMedia.id, id));
    const k = await discardExerciseMedia(tx, m.fileId, c.userId);
    await recordAudit(tx, { ...auditFromCtx(c), action: "exercise_guide.media_remove", entityType: "exercise_guide", entityId: m.guideId });
    return k;
  });
  if (key) await removeBytes(key);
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
    .select({ orgName: organizations.name, orgPhone: organizations.phone, tz: organizations.timezone, petName: patients.name, status: rehabilitationEpisodes.status })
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
    .where(and(eq(homeExercisePrescriptions.organizationId, link.organizationId), eq(homeExercisePrescriptions.episodeId, link.episodeId), eq(homeExercisePrescriptions.status, "active")))
    .orderBy(desc(homeExercisePrescriptions.startDate));
  const media = await mediaOf(db, link.organizationId, exercises.map((x) => x.guideId).filter((g): g is string => Boolean(g)));
  const therapist = alias(users, "therapist");
  const upcoming = await db
    .select({ start: treatmentSessions.scheduledStart, end: treatmentSessions.scheduledEnd, therapistName: therapist.fullName })
    .from(treatmentSessions)
    .innerJoin(therapist, eq(therapist.id, treatmentSessions.therapistId))
    .where(and(eq(treatmentSessions.organizationId, link.organizationId), eq(treatmentSessions.episodeId, link.episodeId), eq(treatmentSessions.status, "scheduled"), gte(treatmentSessions.scheduledStart, new Date())))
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
      media: media.filter((m) => m.guideId === x.guideId).map((m) => ({ id: m.id, kind: m.kind, caption: m.caption, mimeType: m.mimeType, url: exerciseMediaUrl(m.fileId, link.id, OWNER_MEDIA_TTL) })),
    })),
    upcoming: upcoming.map((u) => {
      const s = utcToZoned(u.start, tz);
      return { date: s.dateIso, start: s.time, end: utcToZoned(u.end, tz).time, therapistName: u.therapistName };
    }),
  };
}
