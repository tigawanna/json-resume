import { defineConfig, devices } from "@playwright/test";
import { execFileSync } from "node:child_process";

const port = Number(process.env.PLAYWRIGHT_PORT ?? 3041);
const nestPort = Number(process.env.PLAYWRIGHT_NEST_PORT ?? 5041);
const githubMockPort = Number(process.env.PLAYWRIGHT_GITHUB_MOCK_PORT ?? 3052);
const baseURL = `http://127.0.0.1:${port}`;
const nestOrigin = `http://127.0.0.1:${nestPort}`;
const githubMockURL = `http://127.0.0.1:${githubMockPort}`;
const firebaseAuthOrigin = "http://127.0.0.1:9199";

function e2ePostgresUrl() {
  const explicit = process.env.E2E_POSTGRES_URL ?? process.env.TEST_DATABASE_URL;
  if (explicit) return explicit;

  let output: string;
  try {
    output = execFileSync("pgboxdb", ["run", "--json"], {
      encoding: "utf8",
      env: { ...process.env, PGBOXDB_PORT: process.env.PGBOXDB_PORT ?? "55430" },
    });
  } catch {
    throw new Error("No E2E database: set E2E_POSTGRES_URL or start PGBoxDB");
  }

  const parsed: unknown = JSON.parse(output);
  if (
    !parsed ||
    typeof parsed !== "object" ||
    !("url" in parsed) ||
    typeof parsed.url !== "string"
  ) {
    throw new Error("pgboxdb run did not return a connection URL");
  }
  return parsed.url;
}

const postgresUrl = e2ePostgresUrl();
process.env.E2E_POSTGRES_URL = postgresUrl;
/** `pnpm test:e2e:smoke`: only `@smoke` tests, and global setup warms only their routes. */
const smoke = process.env.E2E_SMOKE === "true";

export default defineConfig({
  testDir: "./e2e",
  ...(smoke ? { grep: /@smoke/ } : {}),
  globalSetup: "./e2e/support/global-setup.ts",
  timeout: 120_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    trace: "on-first-retry",
    testIdAttribute: "data-test",
  },
  webServer: [
    {
      command:
        "firebase emulators:start --only auth --project test-firebase --config ../../firebase.e2e.json",
      url: firebaseAuthOrigin,
      reuseExistingServer: true,
      timeout: 120_000,
    },
    ...(smoke
      ? []
      : [
          {
            command: `pnpm exec tsx ./scripts/mock-github-api.ts`,
            url: githubMockURL,
            reuseExistingServer: true,
            timeout: 30_000,
            env: { PLAYWRIGHT_GITHUB_MOCK_PORT: String(githubMockPort) },
          },
        ]),
    {
      command:
        "pnpm exec tsx ./scripts/setup-postgres.ts && " +
        "pnpm --filter @repo/db db:migrate:postgres && " +
        "pnpm --dir ../nest build && " +
        "pnpm --dir ../nest start:prod",
      url: `${nestOrigin}/health`,
      // Never reuse a stale server: its schema may predate the jsonb migration.
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        NODE_ENV: "test",
        PORT: String(nestPort),
        E2E_POSTGRES_URL: postgresUrl,
        POSTGRES_URL: postgresUrl,
        POSTGRES_POOL_MAX: "2",
        SYNC_PROJECTION_ENABLED: "true",
        FIREBASE_PROJECT_ID: "test-firebase",
        FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9199",
        FRONTEND_URL: baseURL,
        GITHUB_CLIENT_ID: "playwright-github-client-id",
        GITHUB_CLIENT_SECRET: "playwright-github-client-secret",
        GITHUB_API_BASE_URL: githubMockURL,
        ADMIN_BYPASS_SECRET: "",
        OBSERVE_APP_KEY: "",
        OBSERVE_APP_SECRET: "",
      },
    },
    {
      command: `pnpm exec vp dev --port ${port}`,
      url: baseURL,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        VITE_NEST_API_URL: nestOrigin,
        VITE_FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9199",
        VITE_FIREBASE_PROJECT_ID: "test-firebase",
        VITE_SYNC_PROJECTION_ENABLED: "true",
        VITE_CREDITS_ENABLED: "false",
        VITE_E2E: "true",
      },
    },
  ],
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
