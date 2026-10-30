import { afterAll } from "vitest";
import { closeDb } from "@/shared/db/client";
import { loadTestEnv } from "./load-env";

loadTestEnv();
// Integration tests cover every feature, including the ones held back from the live site.
process.env.FEATURE_CLINICAL_EVALUATION ??= "on";

afterAll(async () => {
  await closeDb();
});
