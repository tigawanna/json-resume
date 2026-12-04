/**
 * Keys `apps/nest` reads, split by sensitivity. Config goes on the Lambda as
 * plain env vars. Secrets live in Secrets Manager and are loaded into
 * `process.env` before Nest boots.
 */
const API_CONFIG_KEYS = [
  "FIREBASE_PROJECT_ID",
  "FRONTEND_URL",
  "SERVER_URL",
  "CREDITS_ENABLED",
  "CREDITS_START_AT",
  "SYNC_PROJECTION_ENABLED",
  "POSTGRES_POOL_MAX",
  "GATEWAY_BACKEND_AUDIENCE",
  "GATEWAY_SERVICE_ACCOUNT_EMAIL",
  "GITHUB_API_BASE_URL",
] as const;

export const API_SECRET_KEYS = [
  "POSTGRES_URL",
  "GITHUB_CLIENT_ID",
  "GITHUB_CLIENT_SECRET",
  "OBSERVE_APP_KEY",
  "OBSERVE_APP_SECRET",
] as const;

/** Values set in the deploying shell. Unset keys are left out so Nest's validation reports them. */
function presentValues({ keys }: { keys: readonly string[] }): Record<string, string> {
  const values: Record<string, string> = {};
  for (const key of keys) {
    const value = process.env[key];
    if (value) values[key] = value;
  }
  return values;
}

export function apiConfigEnvironment(): Record<string, string> {
  return { NODE_ENV: "production", ...presentValues({ keys: API_CONFIG_KEYS }) };
}

export function apiSecretValues(): Record<string, string> {
  return presentValues({ keys: API_SECRET_KEYS });
}
