import { sql } from "drizzle-orm";
import { boolean, check, foreignKey, index, integer, pgTable, text, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { pk, tracking, tstz } from "./columns";
import { rehabilitationEpisodes } from "./clinical";
import { files } from "./files";
import { organizations, users } from "./identity";

/**
 * «فیلم‌های آموزشی»: the center's own guides for home exercises — what the exercise is, how to do
 * it, and videos or photos of it. Made by the center admin or a therapist; shown to the owner on
 * the program link (owner's request, 1 آبان 1405).
 */
export const exerciseGuides = pgTable(
  "exercise_guides",
  {
    id: pk(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    title: text("title").notNull(),
    description: text("description"),
    status: text("status").notNull().default("active"),
    /** The center admin shows this guide to other centers, which may add it to their own library. */
    shared: boolean("shared").notNull().default(false),
    /** A guide added from another center's shared library: the original it was copied from. */
    sourceGuideId: uuid("source_guide_id"),
    ...tracking(),
  },
  (t) => [
    unique("exercise_guides_org_id_uq").on(t.organizationId, t.id),
    index("exercise_guides_shared_idx").on(t.shared).where(sql`${t.shared}`),
    uniqueIndex("exercise_guides_adopted_uq").on(t.organizationId, t.sourceGuideId),
    check("exercise_guides_title_chk", sql`length(trim(${t.title})) > 0`),
    check("exercise_guides_status_chk", sql`${t.status} in ('active', 'archived')`),
    index("exercise_guides_org_idx").on(t.organizationId, t.status),
  ],
);

/** Videos and photos of a guide, in display order. */
export const exerciseGuideMedia = pgTable(
  "exercise_guide_media",
  {
    id: pk(),
    organizationId: uuid("organization_id").notNull(),
    guideId: uuid("guide_id").notNull(),
    fileId: uuid("file_id")
      .notNull()
      .references(() => files.id),
    kind: text("kind").notNull(),
    caption: text("caption"),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: tstz("created_at").notNull().defaultNow(),
    createdBy: uuid("created_by").references(() => users.id),
  },
  (t) => [
    foreignKey({ name: "exercise_guide_media_guide_fk", columns: [t.organizationId, t.guideId], foreignColumns: [exerciseGuides.organizationId, exerciseGuides.id] }),
    check("exercise_guide_media_kind_chk", sql`${t.kind} in ('video', 'image')`),
    index("exercise_guide_media_guide_idx").on(t.organizationId, t.guideId, t.sortOrder),
  ],
);

/**
 * The owner's link to an episode's home-exercise program (/h/<token>). Only a hash of the token
 * is stored; a revoked link stops working at once. One live link per episode.
 */
export const ownerProgramLinks = pgTable(
  "owner_program_links",
  {
    id: pk(),
    organizationId: uuid("organization_id").notNull(),
    episodeId: uuid("episode_id").notNull(),
    tokenHash: text("token_hash").notNull().unique("owner_program_links_token_uq"),
    createdAt: tstz("created_at").notNull().defaultNow(),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    revokedAt: tstz("revoked_at"),
    revokedBy: uuid("revoked_by"),
    lastOpenedAt: tstz("last_opened_at"),
  },
  (t) => [
    foreignKey({
      name: "owner_program_links_episode_fk",
      columns: [t.organizationId, t.episodeId],
      foreignColumns: [rehabilitationEpisodes.organizationId, rehabilitationEpisodes.id],
    }),
    uniqueIndex("owner_program_links_live_uq").on(t.episodeId).where(sql`${t.revokedAt} is null`),
  ],
);
