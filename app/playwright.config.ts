import { defineConfig } from "@playwright/test";

// Runs against an already-running server (E2E_BASE_URL) with the system's Microsoft Edge,
// so no browser download is needed.
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    channel: "msedge",
    locale: "fa-IR",
    screenshot: "only-on-failure",
  },
});
