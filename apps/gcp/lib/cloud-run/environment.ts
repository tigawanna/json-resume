import type { GcpConfig } from "../config/index.js";

export function literalEnvironment({ values }: { values: Record<string, string> }) {
  return Object.entries(values).map(([name, value]) => ({ name, value }));
}

export function secretEnvironment({
  name,
  secret,
  version,
}: {
  name: string;
  secret: string;
  version: string;
}) {
  return { name, valueSource: { secretKeyRef: { secret, version } } };
}

/** Env for the Nest HTTP Cloud Run service. Web is Hosting; this is API-only. */
export function nestApiEnvironment({ config }: { config: GcpConfig }) {
  return [
    ...literalEnvironment({
      values: {
        NODE_ENV: config.emulatorEndpoint ? "development" : "production",
        PORT: "8080",
        SERVER_URL: config.serverUrl,
        FRONTEND_URL: config.frontendUrl,
        POSTGRES_POOL_MAX: String(config.postgresPoolMax),
        SYNC_PROJECTION_ENABLED: "false",
        FIREBASE_PROJECT_ID: config.firebaseProjectId,
        GATEWAY_BACKEND_AUDIENCE: config.gatewayBackendAudience,
        ...(config.firebaseAuthEmulatorHost
          ? { FIREBASE_AUTH_EMULATOR_HOST: config.firebaseAuthEmulatorHost }
          : {}),
      },
    }),
    secretEnvironment({
      name: "POSTGRES_URL",
      secret: config.postgresSecretName,
      version: config.secretVersion,
    }),
    ...(config.observeAppKeySecretName && config.observeAppSecretSecretName
      ? [
          secretEnvironment({
            name: "OBSERVE_APP_KEY",
            secret: config.observeAppKeySecretName,
            version: config.secretVersion,
          }),
          secretEnvironment({
            name: "OBSERVE_APP_SECRET",
            secret: config.observeAppSecretSecretName,
            version: config.secretVersion,
          }),
        ]
      : []),
  ];
}

/** Env for the event-log Cloud Run Job. No Firebase/Gateway; Postgres only. */
export function eventLogCompactorEnvironment({ config }: { config: GcpConfig }) {
  return [
    ...literalEnvironment({
      values: {
        NODE_ENV: "production",
        POSTGRES_POOL_MAX: "1",
        COMPACTION_RETENTION_MS: "604800000",
        COMPACTION_DRY_RUN: String(config.compactionDryRun),
        COMPACTION_MAX_USERS: String(config.compactionMaxUsers),
        COMPACTION_MAX_EVENTS_PER_USER: String(config.compactionMaxEventsPerUser),
        COMPACTION_TIME_BUDGET_MS: String(config.compactionTimeBudgetMs),
      },
    }),
    secretEnvironment({
      name: "POSTGRES_URL",
      secret: config.postgresSecretName,
      version: config.secretVersion,
    }),
  ];
}
