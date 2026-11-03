import { and, count, desc, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { auditFromCtx, recordAudit } from "@/modules/audit/service";
import { requireOrg, requirePermission, type AuthContext } from "@/modules/auth/context";
import { getDb } from "@/shared/db/client";
import { exerciseGuideMedia, files, memberships } from "@/shared/db/schema";
import { DOCUMENT_KINDS } from "@/shared/db/schema/codes";
import { errors } from "@/shared/errors/app-error";
import { cleanFileName, sniffFileType, type SniffedType } from "@/shared/storage/file-type";
import { finishIncoming, removeBytes, storeBytes, storeStream, TooLargeError } from "@/shared/storage/local";
import { signFileUrl } from "@/shared/storage/signed-url";
import { parseInput } from "@/shared/validation/text";

export type Upload = { name: string; bytes: Uint8Array };

const MB = 1024 * 1024;
/** Training videos are clips recorded on a phone; a minute of phone video is often 100 MB or more. */
export const EXERCISE_MEDIA_MAX_MB = 200;
const RULES = {
  clinician_document: { maxBytes: 8 * MB, types: ["application/pdf", "image/png", "image/jpeg", "image/webp"], label: "PDF یا تصویر (PNG، JPG، WebP) تا ۸ مگابایت" },
  organization_logo: { maxBytes: 2 * MB, types: ["image/png", "image/jpeg", "image/webp"], label: "تصویر PNG، JPG یا WebP تا ۲ مگابایت" },
  clinical_image: { maxBytes: 15 * MB, types: ["application/pdf", "image/png", "image/jpeg", "image/webp"], label: "تصویر (JPG، PNG، WebP) یا گزارش PDF تا ۱۵ مگابایت" },
  exercise_media: {
    maxBytes: EXERCISE_MEDIA_MAX_MB * MB,
    types: ["video/mp4", "video/quicktime", "video/webm", "image/png", "image/jpeg", "image/webp"],
    label: `فیلم (MP4، MOV، WebM) یا عکس (JPG، PNG، WebP) تا ${EXERCISE_MEDIA_MAX_MB} مگابایت`,
  },
} as const;
const MAX_DOCUMENTS_PER_USER = 20;
const DOC_LINK_TTL = 10 * 60;
const LOGO_LINK_TTL = 60 * 60;

const fileError = (message: string) => errors.validation([{ field: "file", rule: "file", message }]);

function validateUpload(upload: Upload, purpose: keyof typeof RULES): SniffedType {
  const rule = RULES[purpose];
  if (upload.bytes.byteLength === 0) throw fileError("فایلی انتخاب نشده است.");
  if (upload.bytes.byteLength > rule.maxBytes) throw fileError(`حجم فایل بیش از حد مجاز است. مجاز: ${rule.label}.`);
  const type = sniffFileType(upload.bytes);
  if (!type || !(rule.types as readonly string[]).includes(type.mime)) throw fileError(`نوع فایل پذیرفته نیست. مجاز: ${rule.label}.`);
  return type;
}

/** Stores the bytes, then the row; if the row fails the bytes are removed again. */
async function persist(
  upload: Upload,
  type: SniffedType,
  row: Omit<typeof files.$inferInsert, "originalName" | "mimeType" | "sizeBytes" | "sha256" | "storageKey">,
  audit: Parameters<typeof recordAudit>[1],
  before?: (tx: Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0]) => Promise<string[]>,
  after?: (tx: Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0], fileId: string) => Promise<void>,
) {
  const stored = await storeBytes(upload.bytes);
  try {
    return await getDb().transaction(async (tx) => {
      const obsoleteKeys = before ? await before(tx) : [];
      const [f] = await tx
        .insert(files)
        .values({
          ...row,
          originalName: cleanFileName(upload.name),
          mimeType: type.mime,
          sizeBytes: upload.bytes.byteLength,
          sha256: stored.sha256,
          storageKey: stored.key,
        })
        .returning({ id: files.id });
      await recordAudit(tx, { ...audit, entityType: "file", entityId: f.id });
      if (after) await after(tx, f.id);
      return { id: f.id, obsoleteKeys };
    });
  } catch (e) {
    await removeBytes(stored.key);
    throw e;
  }
}

// ---------------------------------------------------------------------------
// Clinician documents (owned by the user, visible to admins of centers they belong to)
// ---------------------------------------------------------------------------

export async function uploadClinicianDocument(ctx: AuthContext, upload: Upload, documentKind: unknown) {
  const kind = parseInput(
    z.object({ documentKind: z.enum(DOCUMENT_KINDS) }),
    { documentKind: documentKind === "" ? undefined : documentKind },
  ).documentKind;
  const type = validateUpload(upload, "clinician_document");
  const [{ n }] = await getDb()
    .select({ n: count() })
    .from(files)
    .where(and(eq(files.ownerUserId, ctx.userId), isNull(files.deletedAt)));
  if (n >= MAX_DOCUMENTS_PER_USER) throw errors.businessRule("TOO_MANY_DOCUMENTS", `حداکثر ${MAX_DOCUMENTS_PER_USER} مدرک می‌توانید بارگذاری کنید.`);
  const { id } = await persist(
    upload,
    type,
    { purpose: "clinician_document", ownerUserId: ctx.userId, documentKind: kind, createdBy: ctx.userId },
    { ...auditFromCtx(ctx), organizationId: null, action: "file.upload", metadata: { purpose: "clinician_document", kind } },
  );
  return { id };
}

type DocumentRow = { id: string; documentKind: string | null; originalName: string; mimeType: string; sizeBytes: number; createdAt: Date };

function withLinks<T extends DocumentRow>(rows: T[], viewer: string) {
  return rows.map((r) => ({
    ...r,
    viewUrl: signFileUrl(r.id, viewer, DOC_LINK_TTL, "inline"),
    downloadUrl: signFileUrl(r.id, viewer, DOC_LINK_TTL, "attachment"),
  }));
}

const documentColumns = {
  id: files.id,
  documentKind: files.documentKind,
  originalName: files.originalName,
  mimeType: files.mimeType,
  sizeBytes: files.sizeBytes,
  createdAt: files.createdAt,
  ownerUserId: files.ownerUserId,
};

export async function listMyDocuments(ctx: AuthContext) {
  const rows = await getDb()
    .select(documentColumns)
    .from(files)
    .where(and(eq(files.ownerUserId, ctx.userId), eq(files.purpose, "clinician_document"), isNull(files.deletedAt)))
    .orderBy(desc(files.createdAt));
  return withLinks(rows, ctx.userId);
}

export async function deleteMyDocument(ctx: AuthContext, fileId: string) {
  const id = parseInput(z.uuid(), fileId);
  const db = getDb();
  const key = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(files)
      .set({ deletedAt: new Date(), deletedBy: ctx.userId })
      .where(and(eq(files.id, id), eq(files.ownerUserId, ctx.userId), isNull(files.deletedAt)))
      .returning({ key: files.storageKey });
    if (!row) throw errors.notFound();
    await recordAudit(tx, { ...auditFromCtx(ctx), organizationId: null, action: "file.delete", entityType: "file", entityId: id });
    return row.key;
  });
  await removeBytes(key);
}

/**
 * Documents of the center's members and applicants, for the membership decision.
 * Only users with a pending or active membership in the active organization are included.
 */
export async function listMemberDocuments(ctx: AuthContext) {
  const c = requireOrg(ctx, "member.manage");
  const rows = await getDb()
    .select(documentColumns)
    .from(files)
    .innerJoin(
      memberships,
      and(
        eq(memberships.userId, files.ownerUserId),
        eq(memberships.organizationId, c.organizationId),
        inArray(memberships.status, ["pending", "active"]),
      ),
    )
    .where(and(eq(files.purpose, "clinician_document"), isNull(files.deletedAt)))
    .orderBy(desc(files.createdAt));
  const byUser = new Map<string, ReturnType<typeof withLinks>>();
  for (const doc of withLinks(rows, c.userId)) {
    const owner = doc.ownerUserId!;
    byUser.set(owner, [...(byUser.get(owner) ?? []), doc]);
  }
  return byUser;
}

/** Documents of the given accounts, for the platform admin who approves therapists. */
export async function listAccountDocuments(ctx: AuthContext, userIds: string[]) {
  requirePermission(ctx, "platform.account.review");
  const byUser = new Map<string, ReturnType<typeof withLinks>>();
  if (userIds.length === 0) return byUser;
  const rows = await getDb()
    .select(documentColumns)
    .from(files)
    .where(and(eq(files.purpose, "clinician_document"), isNull(files.deletedAt), inArray(files.ownerUserId, userIds)))
    .orderBy(desc(files.createdAt));
  for (const doc of withLinks(rows, ctx.userId)) {
    const owner = doc.ownerUserId!;
    byUser.set(owner, [...(byUser.get(owner) ?? []), doc]);
  }
  return byUser;
}

// ---------------------------------------------------------------------------
// Organization logo
// ---------------------------------------------------------------------------

export async function setOrganizationLogo(ctx: AuthContext, upload: Upload) {
  const c = requireOrg(ctx, "org.manage");
  const type = validateUpload(upload, "organization_logo");
  const { obsoleteKeys } = await persist(
    upload,
    type,
    { purpose: "organization_logo", organizationId: c.organizationId, createdBy: c.userId },
    { ...auditFromCtx(c), action: "organization.logo.set" },
    async (tx) => {
      // The previous logo is replaced.
      const old = await tx
        .update(files)
        .set({ deletedAt: new Date(), deletedBy: c.userId })
        .where(and(eq(files.organizationId, c.organizationId), eq(files.purpose, "organization_logo"), isNull(files.deletedAt)))
        .returning({ key: files.storageKey });
      return old.map((o) => o.key);
    },
  );
  await Promise.all(obsoleteKeys.map(removeBytes));
}

export async function removeOrganizationLogo(ctx: AuthContext) {
  const c = requireOrg(ctx, "org.manage");
  const keys = await getDb().transaction(async (tx) => {
    const old = await tx
      .update(files)
      .set({ deletedAt: new Date(), deletedBy: c.userId })
      .where(and(eq(files.organizationId, c.organizationId), eq(files.purpose, "organization_logo"), isNull(files.deletedAt)))
      .returning({ key: files.storageKey });
    if (old.length) await recordAudit(tx, { ...auditFromCtx(c), action: "organization.logo.remove" });
    return old.map((o) => o.key);
  });
  await Promise.all(keys.map(removeBytes));
}

/** Signed logo links for organizations the viewer belongs to (for the header). */
export async function getOrganizationLogoUrls(viewerId: string, organizationIds: string[]) {
  if (organizationIds.length === 0) return new Map<string, string>();
  const rows = await getDb()
    .select({ id: files.id, organizationId: files.organizationId })
    .from(files)
    .where(and(eq(files.purpose, "organization_logo"), isNull(files.deletedAt), inArray(files.organizationId, organizationIds)));
  return new Map(rows.map((r) => [r.organizationId!, signFileUrl(r.id, viewerId, LOGO_LINK_TTL, "inline")]));
}

// ---------------------------------------------------------------------------
// Download (called by the signed-link route; the link itself is the authorization)
// ---------------------------------------------------------------------------

export async function loadFileForDownload(fileId: string) {
  const [row] = await getDb()
    .select({
      id: files.id,
      purpose: files.purpose,
      organizationId: files.organizationId,
      originalName: files.originalName,
      mimeType: files.mimeType,
      sizeBytes: files.sizeBytes,
      storageKey: files.storageKey,
    })
    .from(files)
    .where(and(eq(files.id, fileId), isNull(files.deletedAt)));
  return row ?? null;
}

// ---------------------------------------------------------------------------
// Clinical images (diagnostic imaging of referrals and episodes)
// ---------------------------------------------------------------------------

/**
 * Stores a clinical image for `organizationId` (the treating center) and lets the caller link
 * it in the same transaction. Authorization is the caller's job (referral or episode access).
 */
export async function storeClinicalImage(
  ctx: AuthContext,
  organizationId: string,
  upload: Upload,
  link: (tx: Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0], fileId: string) => Promise<void>,
) {
  const type = validateUpload(upload, "clinical_image");
  const { id } = await persist(
    upload,
    type,
    { purpose: "clinical_image", organizationId, createdBy: ctx.userId },
    { ...auditFromCtx(ctx), organizationId, action: "file.upload", metadata: { purpose: "clinical_image" } },
    undefined,
    link,
  );
  return { id };
}

/** Checks size and real type before anything is created (multi-image forms). */
export function checkClinicalImage(upload: Upload) {
  validateUpload(upload, "clinical_image");
}

export const clinicalImageUrl = (fileId: string, viewerId: string) => signFileUrl(fileId, viewerId, DOC_LINK_TTL, "inline");

// ---------------------------------------------------------------------------
// Training videos and photos («فیلم‌های آموزشی»)
// ---------------------------------------------------------------------------

/** Stores a training video or photo of the center and links it in the same transaction. */
export async function storeExerciseMedia(
  ctx: AuthContext,
  organizationId: string,
  upload: Upload,
  link: (tx: Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0], fileId: string, kind: "video" | "image") => Promise<void>,
) {
  const type = validateUpload(upload, "exercise_media");
  const kind = type.mime.startsWith("video/") ? "video" : "image";
  const { id } = await persist(
    upload,
    type,
    { purpose: "exercise_media", organizationId, createdBy: ctx.userId },
    { ...auditFromCtx(ctx), organizationId, action: "file.upload", metadata: { purpose: "exercise_media", kind } },
    undefined,
    (tx, fileId) => link(tx, fileId, kind),
  );
  return { id, kind };
}

/**
 * Streams a training video or photo to disk (it never sits in memory whole), checks its real type
 * from the first bytes, then records it and links it in one transaction. Nothing is kept on failure.
 */
export async function storeExerciseMediaStream(
  ctx: AuthContext,
  organizationId: string,
  upload: { name: string; body: ReadableStream<Uint8Array> },
  link: (tx: Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0], fileId: string, kind: "video" | "image") => Promise<void>,
) {
  const rule = RULES.exercise_media;
  let stored: Awaited<ReturnType<typeof storeStream>>;
  try {
    stored = await storeStream(upload.body, rule.maxBytes);
  } catch (e) {
    if (e instanceof TooLargeError) throw fileError(`حجم فایل بیش از حد مجاز است. مجاز: ${rule.label}.`);
    throw e;
  }
  return recordExerciseMedia(ctx, organizationId, stored, upload.name, link);
}

/** Exercise media upload limit, for checks before the bytes arrive. */
export const EXERCISE_MEDIA_MAX_BYTES = RULES.exercise_media.maxBytes;
export const exerciseMediaTooLarge = () => fileError(`حجم فایل بیش از حد مجاز است. مجاز: ${RULES.exercise_media.label}.`);

/** Completes an upload sent in pieces (storage/local incoming) and records it like any other. */
export async function storeExerciseMediaFromIncoming(
  ctx: AuthContext,
  organizationId: string,
  incomingId: string,
  name: string,
  link: (tx: Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0], fileId: string, kind: "video" | "image") => Promise<void>,
) {
  const stored = await finishIncoming(incomingId);
  return recordExerciseMedia(ctx, organizationId, stored, name, link);
}

/** Checks the real type of bytes already on disk, then records and links them; removes them on failure. */
async function recordExerciseMedia(
  ctx: AuthContext,
  organizationId: string,
  stored: { key: string; sha256: string; size: number; head: Uint8Array },
  name: string,
  link: (tx: Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0], fileId: string, kind: "video" | "image") => Promise<void>,
) {
  const rule = RULES.exercise_media;
  try {
    if (stored.size === 0) throw fileError("فایلی انتخاب نشده است.");
    const type = sniffFileType(stored.head);
    if (!type || !(rule.types as readonly string[]).includes(type.mime)) throw fileError(`نوع فایل پذیرفته نیست. مجاز: ${rule.label}.`);
    const kind = type.mime.startsWith("video/") ? "video" : "image";
    const id = await getDb().transaction(async (tx) => {
      const [f] = await tx
        .insert(files)
        .values({
          purpose: "exercise_media",
          organizationId,
          createdBy: ctx.userId,
          originalName: cleanFileName(name),
          mimeType: type.mime,
          sizeBytes: stored.size,
          sha256: stored.sha256,
          storageKey: stored.key,
        })
        .returning({ id: files.id });
      await recordAudit(tx, {
        ...auditFromCtx(ctx),
        organizationId,
        action: "file.upload",
        entityType: "file",
        entityId: f.id,
        metadata: { purpose: "exercise_media", kind },
      });
      await link(tx, f.id, kind);
      return f.id;
    });
    return { id, kind };
  } catch (e) {
    await removeBytes(stored.key);
    throw e;
  }
}

/**
 * Removes a training file once nothing shows it any more (row soft-deleted, bytes removed by the
 * caller). A video another center added from the shared library keeps playing there.
 */
export async function discardExerciseMedia(tx: Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0], fileId: string, by: string) {
  const [{ n }] = await tx.select({ n: count() }).from(exerciseGuideMedia).where(eq(exerciseGuideMedia.fileId, fileId));
  if (n > 0) return null;
  const [row] = await tx.update(files).set({ deletedAt: new Date(), deletedBy: by }).where(and(eq(files.id, fileId), isNull(files.deletedAt))).returning({ key: files.storageKey });
  return row?.key ?? null;
}

/** Links to training media: staff get an hour; the owner's program page a few hours. */
export const exerciseMediaUrl = (fileId: string, viewer: string, ttlSeconds = 60 * 60) => signFileUrl(fileId, viewer, ttlSeconds, "inline");
