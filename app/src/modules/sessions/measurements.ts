import "server-only";
import { and, asc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { auditFromCtx, recordAudit } from "@/modules/audit/service";
import { canAccessFacility, requireOrg, type AuthContext, type OrgContext } from "@/modules/auth/context";
import { getDb, type Executor } from "@/shared/db/client";
import { clinicalMeasureDefinitions, clinicalMeasurements, treatmentSessions, users } from "@/shared/db/schema";
import { GAIT_CONTEXTS, LIMB_CODES, SIDE_CODES } from "@/shared/db/schema/codes";
import { errors } from "@/shared/errors/app-error";
import { optionalEnum, parseInput, toLatinDigits } from "@/shared/validation/text";

// §6.5 «اندازه‌گیری عملکرد»: the measures chosen in the episode's plan, recorded in a session —
// not every measure every time. Each value is a clinical measurement linked to the session, so it
// joins the same «روند بهبود» series as the assessments. A wrong value is superseded, never deleted.

export const sessionMeasurementInput = z.object({
  measureDefinitionId: z.uuid({ error: "معیار را انتخاب کنید." }),
  value: z.preprocess((v) => (typeof v === "string" ? toLatinDigits(v).trim() : v), z.union([z.string().min(1, "مقدار را وارد کنید."), z.number()])),
  sideCode: optionalEnum(SIDE_CODES),
  limbCode: optionalEnum(LIMB_CODES),
  contextCode: optionalEnum(GAIT_CONTEXTS),
});

async function loadSession(tx: Executor, c: OrgContext, sessionId: string) {
  const id = parseInput(z.uuid(), sessionId);
  const [s] = await tx.select().from(treatmentSessions).where(and(eq(treatmentSessions.id, id), eq(treatmentSessions.organizationId, c.organizationId)));
  if (!s || !canAccessFacility(c, s.facilityId)) throw errors.notFound();
  return s;
}

export async function listSessionMeasurements(ctx: AuthContext, sessionId: string) {
  const c = requireOrg(ctx, "episode.read");
  const db = getDb();
  const s = await loadSession(db, c, sessionId);
  return db
    .select({
      id: clinicalMeasurements.id,
      labelFa: clinicalMeasureDefinitions.labelFa,
      unit: clinicalMeasurements.unitCode,
      valueNumeric: clinicalMeasurements.valueNumeric,
      valueCode: clinicalMeasurements.valueCode,
      options: clinicalMeasureDefinitions.options,
      side: clinicalMeasurements.sideCode,
      limb: clinicalMeasurements.limbCode,
      context: clinicalMeasurements.contextCode,
      measuredBy: users.fullName,
    })
    .from(clinicalMeasurements)
    .innerJoin(clinicalMeasureDefinitions, eq(clinicalMeasureDefinitions.id, clinicalMeasurements.measureDefinitionId))
    .innerJoin(users, eq(users.id, clinicalMeasurements.measuredBy))
    .where(and(eq(clinicalMeasurements.organizationId, c.organizationId), eq(clinicalMeasurements.sessionId, s.id), isNull(clinicalMeasurements.supersededAt)))
    .orderBy(asc(clinicalMeasurements.createdAt));
}

export async function recordSessionMeasurement(ctx: AuthContext, sessionId: string, raw: unknown) {
  const c = requireOrg(ctx, "session.record");
  const input = parseInput(sessionMeasurementInput, raw);
  return getDb().transaction(async (tx) => {
    const s = await loadSession(tx, c, sessionId);
    if (s.status !== "completed" && s.status !== "scheduled") throw errors.businessRule("SESSION_CLOSED", "برای جلسه‌ی لغوشده اندازه‌گیری ثبت نمی‌شود.");
    const [m] = await tx.select().from(clinicalMeasureDefinitions).where(eq(clinicalMeasureDefinitions.id, input.measureDefinitionId));
    if (!m || (m.organizationId && m.organizationId !== c.organizationId) || m.status !== "published") {
      throw errors.validation([{ field: "measureDefinitionId", rule: "published", message: "فقط معیار منتشرشده ثبت می‌شود." }]);
    }
    let valueNumeric: number | null = null;
    let valueCode: string | null = null;
    if (m.dataType === "numeric") {
      const n = typeof input.value === "number" ? input.value : Number(input.value);
      if (!Number.isFinite(n)) throw errors.validation([{ field: "value", rule: "number", message: "عدد معتبر نیست." }]);
      if ((m.min != null && n < m.min) || (m.max != null && n > m.max)) {
        throw errors.validation([{ field: "value", rule: "range", message: `باید بین ${m.min ?? "…"} و ${m.max ?? "…"} باشد.` }]);
      }
      valueNumeric = n;
    } else {
      const o = m.options.find((x) => x.code === String(input.value)) ?? m.options.find((x) => String(x.value) === String(input.value));
      if (!o) throw errors.validation([{ field: "value", rule: "level", message: "این مقدار یکی از سطح‌های مقیاس نیست." }]);
      valueCode = o.code;
      valueNumeric = o.value;
    }
    const [row] = await tx
      .insert(clinicalMeasurements)
      .values({
        organizationId: c.organizationId,
        patientId: s.patientId,
        episodeId: s.episodeId,
        sessionId: s.id,
        measureDefinitionId: m.id,
        valueNumeric,
        valueCode,
        unitCode: m.unitCode ?? "score",
        sideCode: input.sideCode ?? null,
        limbCode: input.limbCode ?? null,
        contextCode: input.contextCode ?? null,
        measuredAt: s.startedAt ?? s.scheduledStart,
        measuredBy: c.userId,
      })
      .returning({ id: clinicalMeasurements.id });
    await recordAudit(tx, { ...auditFromCtx(c), action: "session.measurement_add", entityType: "session", entityId: s.id, metadata: { measure: m.measureCode } });
    return row;
  });
}

/** A wrong value is withdrawn (superseded); the record stays in the history. */
export async function withdrawSessionMeasurement(ctx: AuthContext, measurementId: string) {
  const c = requireOrg(ctx, "session.record");
  const id = parseInput(z.uuid(), measurementId);
  await getDb().transaction(async (tx) => {
    const [m] = await tx
      .select({ id: clinicalMeasurements.id, sessionId: clinicalMeasurements.sessionId })
      .from(clinicalMeasurements)
      .where(and(eq(clinicalMeasurements.id, id), eq(clinicalMeasurements.organizationId, c.organizationId), isNull(clinicalMeasurements.supersededAt)));
    if (!m?.sessionId) throw errors.notFound();
    await loadSession(tx, c, m.sessionId);
    await tx.update(clinicalMeasurements).set({ supersededAt: new Date() }).where(eq(clinicalMeasurements.id, id));
    await recordAudit(tx, { ...auditFromCtx(c), action: "session.measurement_withdraw", entityType: "session", entityId: m.sessionId });
  });
}
