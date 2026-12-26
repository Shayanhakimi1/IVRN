/**
 * Clinical evaluation held back for the next release (FEATURE_CLINICAL_EVALUATION off): its
 * permissions are withdrawn for every role, so assessments and goals cannot be written by any
 * route; the APIs answer 404 and the pages show «در به‌روزرسانی بعدی» (section layouts).
 */
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { can } from "@/modules/auth/context";
import { createEpisode } from "@/modules/episodes/service";
import { createGoal } from "@/modules/goals/service";
import { createPatient } from "@/modules/patients/service";
import { proxy } from "@/proxy";
import { AppError } from "@/shared/errors/app-error";
import { NextRequest } from "next/server";
import { addMember, closeMigrator, contextFor, createOrganization, newEpisodeInput, newPatientInput, resetDb } from "../support/fixtures";

const err = async (p: Promise<unknown>) => (await p.then(() => null).catch((e) => e)) as AppError | null;
let adminUser: string;
let orgId: string;

beforeEach(async () => {
  await resetDb();
  const org = await createOrganization();
  orgId = org.organizationId;
  adminUser = org.adminUsername;
  process.env.FEATURE_CLINICAL_EVALUATION = "off";
});
afterEach(() => {
  process.env.FEATURE_CLINICAL_EVALUATION = "on";
});
afterAll(closeMigrator);

describe("clinical evaluation switched off", () => {
  it("withdraws the evaluation permissions from every role and keeps the rest", async () => {
    const admin = await contextFor(adminUser);
    const clin = (await addMember(admin, orgId, "clinician")).ctx;
    for (const ctx of [admin, clin]) {
      expect(can(ctx, "assessment.create")).toBe(false);
      expect(can(ctx, "goal.manage")).toBe(false);
      expect(can(ctx, "template.manage")).toBe(false);
      expect(can(ctx, "episode.read")).toBe(true);
      expect(can(ctx, "session.schedule")).toBe(true);
    }
    const p = await createPatient(clin, newPatientInput());
    const e = await createEpisode(clin, p.id, newEpisodeInput());
    expect((await err(createGoal(clin, e.id, { measureDefinitionId: "00000000-0000-7000-8000-000000000000", targetValue: "10" })))?.code).toBe("FORBIDDEN");
  });

  it("the proxy answers 404 for the held-back APIs and lets everything else through", async () => {
    const api = proxy(new NextRequest("https://app.vetrehabiran.org/api/v1/episodes/abc/goals", { method: "POST" }));
    expect(api.status).toBe(404);
    expect(await api.json()).toMatchObject({ error: { code: "FEATURE_NOT_AVAILABLE" } });
    const other = proxy(new NextRequest("https://app.vetrehabiran.org/api/v1/episodes/abc/sessions"));
    expect(other.headers.get("x-middleware-next")).toBe("1");

    process.env.FEATURE_CLINICAL_EVALUATION = "on";
    expect(proxy(new NextRequest("https://app.vetrehabiran.org/api/v1/goals")).headers.get("x-middleware-next")).toBe("1");
  });
});
