import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  testMatch: "ui.spec.ts",
  use: {
    baseURL: "http://127.0.0.1:4319",
    channel:
      process.env.FORM_BROWSER ||
      (process.platform === "win32" ? "msedge" : undefined),
    viewport: { width: 1600, height: 1000 },
    trace: "retain-on-failure",
  },
  workers: 1,
  timeout: 60000,
  webServer: {
    command: "node --import tsx scripts/ui-test-server.ts",
    url: "http://127.0.0.1:4319/api/health",
    reuseExistingServer: process.env.FORM_UI_REUSE === "1",
    timeout: 60000,
  },
});
