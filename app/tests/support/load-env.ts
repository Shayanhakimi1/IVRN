import { config } from "dotenv";

/** Loads .env.local and points the app at the TEST database (never the dev database). */
export function loadTestEnv() {
  config({ path: ".env.local", quiet: true });
  const app = process.env.TEST_DATABASE_URL;
  const migrator = process.env.TEST_DATABASE_MIGRATOR_URL;
  if (!app || !migrator) throw new Error("TEST_DATABASE_URL / TEST_DATABASE_MIGRATOR_URL must be set");
  if (!/webphysio_test/.test(app) || !/webphysio_test/.test(migrator)) {
    throw new Error("Refusing to run tests against a non-test database");
  }
  process.env.DATABASE_URL = app;
  process.env.UPLOAD_DIR = process.env.TEST_UPLOAD_DIR ?? "D:/devtools/uploads/webphysio_test";
  process.env.LOG_LEVEL = "silent";
  return { app, migrator };
}
