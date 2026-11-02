import { readFileSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import type { AuthContext } from "@/modules/auth/context";
import { hashPassword } from "@/modules/auth/password";
import { buildAuthContext, login, resolveSession } from "@/modules/auth/service";
import { decideClinician } from "@/modules/accounts/service";
import { decideMembership, registerClinician } from "@/modules/memberships/service";
import { decideOrganization, registerOrganization } from "@/modules/organizations/service";
import { getDb } from "@/shared/db/client";
import { users } from "@/shared/db/schema";
import type { RoleCode } from "@/shared/db/schema/codes";

export const PASSWORD = "correct-horse-battery";
export const meta = () => ({ requestId: randomUUID(), ip: "10.0.0.1", userAgent: "vitest" });

let migratorPool: Pool | undefined;
/** Connection with the schema-owner role, for test setup only (truncate, raw checks). */
export function migratorDb(): Pool {
  migratorPool ??= new Pool({ connectionString: process.env.TEST_DATABASE_MIGRATOR_URL, max: 2 });
  return migratorPool;
}

export async function closeMigrator() {
  await migratorPool?.end();
  migratorPool = undefined;
}

export async function resetDb() {
  const { rows } = await migratorDb().query<{ tablename: string }>(
    `select tablename from pg_tables where schemaname = 'public' and tablename not like '\\_\\_%'`,
  );
  if (rows.length) {
    await migratorDb().query(`truncate ${rows.map((r) => `"${r.tablename}"`).join(", ")} restart identity cascade`);
  }
  // Reference data seeded by migrations comes back exactly as the migration defines it.
  await migratorDb().query(seedSql());
}

const afterFirstStatement = (sqlText: string) => sqlText.slice(sqlText.indexOf("--> statement-breakpoint") + "--> statement-breakpoint".length);

let seed: string | undefined;
function seedSql(): string {
  if (!seed) {
    const dir = path.resolve(__dirname, "../../migrations");
    const sqlText = readFileSync(path.join(dir, "0005_sessions_overlap_and_seed.sql"), "utf8");
    // The catalog as migrations leave it: 0005 seeds it, 0007 aligns it with the legacy list.
    // 0009 seeds the measure catalog (drafts awaiting clinical approval).
    const measures = readFileSync(path.join(dir, "0009_assessment_rules_and_seed.sql"), "utf8");
    seed = [
      sqlText.slice(sqlText.indexOf("INSERT INTO modality_definitions")),
      readFileSync(path.join(dir, "0007_legacy_service_catalog.sql"), "utf8"),
      measures.slice(measures.indexOf("INSERT INTO clinical_measure_definitions")),
      // 0016: measures of the starter forms (from the product owner's UI prototype).
      readFileSync(path.join(dir, "0016_prototype_measures.sql"), "utf8"),
      // 0018 rewrites the measure notes; 0019 (after its column change) adds the level guides.
      readFileSync(path.join(dir, "0018_neutral_measure_sources.sql"), "utf8"),
      afterFirstStatement(readFileSync(path.join(dir, "0019_field_examples_measure_guides.sql"), "utf8")),
      // 0021: «درصد تحمل وزن» measure and the MCS level wording.
      readFileSync(path.join(dir, "0021_weight_bearing_measure_mcs_labels.sql"), "utf8"),
    ]
      .map((s) => s.replaceAll("--> statement-breakpoint", ""))
      .join(";\n");
  }
  return seed;
}

/** Logs in through the real login path and builds the request context. */
export async function contextFor(username: string, password = PASSWORD): Promise<AuthContext> {
  const m = meta();
  const { token } = await login({ username, password }, m);
  return contextFromToken(token);
}

export async function contextFromToken(token: string): Promise<AuthContext> {
  const session = await resolveSession(token);
  if (!session) throw new Error("session did not resolve");
  return buildAuthContext(session, { requestId: randomUUID(), ip: "10.0.0.1" });
}

let seq = 0;
const uniq = (p: string) => `${p}${++seq}${Date.now().toString(36)}`;
const mobileFor = (n: number) => `0912${String(1000000 + n).slice(-7)}`;

export async function createPlatformAdmin() {
  const username = uniq("admin");
  await getDb()
    .insert(users)
    .values({ username, passwordHash: await hashPassword(PASSWORD), fullName: "مدیر پلتفرم", isPlatformAdmin: true });
  return { username, ctx: await contextFor(username) };
}

/** Registers a center and (optionally) approves it. Returns the admin's username and ids. */
export async function createOrganization(opts: { name?: string; approve?: boolean; platformAdmin?: AuthContext } = {}) {
  const username = uniq("orgadmin");
  const { organizationId, userId } = await registerOrganization(
    {
      organization: {
        name: opts.name ?? uniq("مرکز "),
        province: "تهران",
        city: "تهران",
        address: "خیابان آزمایش",
        phone: "02100000000",
        licenseStatus: "establishment",
        activityAreas: ["pets"],
      },
      admin: { username, password: PASSWORD, fullName: "مدیر مرکز", mobile: mobileFor(++seq) },
    },
    meta(),
  );
  if (opts.approve !== false) {
    const admin = opts.platformAdmin ?? (await createPlatformAdmin()).ctx;
    await decideOrganization(admin, organizationId, { decision: "approve" });
  }
  return { organizationId, adminUserId: userId, adminUsername: username };
}

/** The platform admin approves a therapist who signed up (their memberships give access only then). */
export async function approveClinician(userId: string) {
  await decideClinician((await createPlatformAdmin()).ctx, userId, { decision: "approve" });
}

/** Registers a user who requests membership and gets approved with the given role. */
export async function addMember(orgAdmin: AuthContext, organizationId: string, role: RoleCode, facilityIds?: string[]) {
  const username = uniq(role);
  const { userId, membershipId } = await registerClinician(
    {
      account: { username, password: PASSWORD, fullName: `کاربر ${role}`, mobile: mobileFor(++seq) },
      profile: { activityAreas: ["pets"] },
      organizationId,
    },
    meta(),
  );
  await approveClinician(userId);
  await decideMembership(orgAdmin, membershipId!, { action: "approve", roleCode: role, facilityIds });
  return { userId, membershipId: membershipId!, username, ctx: await contextFor(username) };
}

export const newPatientInput = (over: Record<string, unknown> = {}) => ({
  patient: { name: uniq("پاپی"), speciesCode: "dog", sexCode: "male", ...over },
  owners: [{ owner: { fullName: "مالک آزمایشی", mobile: mobileFor(++seq) } }],
});

export const newEpisodeInput = (over: Record<string, unknown> = {}) => ({
  primaryTrack: "orthopedics",
  diagnosisText: "پارگی رباط صلیبی قدامی",
  startDate: "2026-10-01",
  affectedLimbs: ["RH"],
  ...over,
});
