import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.PORT ?? 4173);

export default defineConfig({
  testDir: "e2e",
  workers: 1,
  fullyParallel: false,
  reporter: "list",
  use: { baseURL: `http://localhost:${port}`, ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
  webServer: {
    command: `npm run build && FOLIO_DATA_DIR=memory:// npx vite preview --port ${port} --strictPort`,
    url: `http://localhost:${port}/api/me`,
    ignoreHTTPSErrors: true,
    reuseExistingServer: false,
    timeout: 180_000,
    env: { VITE_CONFIG_NATIVE_IGNORE_WARNING: "true" },
  },
});
