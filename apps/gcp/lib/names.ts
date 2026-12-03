/** Live GCP resource IDs. Product prefix is `cravfted-`, not `ajr-`. */

export const GCP_APPLICATION = "cravfted";

/** Nest, jobs, registry: same metro as Neon AWS eu-central-1 (Frankfurt). */
export const GCP_COMPUTE_REGION = "europe-west3";
/**
 * API Gateway cannot deploy in europe-west3. Belgium is the nearest listed
 * region (https://cloud.google.com/api-gateway/docs/deploying-api).
 */
export const GCP_GATEWAY_REGION = "europe-west1";
export const API_GATEWAY_REGIONS = [
  "asia-northeast1",
  "australia-southeast1",
  "europe-west1",
  "europe-west2",
  "us-east1",
  "us-east4",
  "us-central1",
  "us-west2",
  "us-west3",
  "us-west4",
] as const;

export function cravftedLabels({ component }: { component?: string } = {}) {
  return {
    application: GCP_APPLICATION,
    "managed-by": "pulumi",
    ...(component ? { component } : {}),
  };
}

export const gcpNames = {
  nestApi: "cravfted-nest",
  nestApiAudience: "https://cravfted-nest",
  eventLogCompactor: "cravfted-event-log-compactor",
  weeklyCompactor: "cravfted-weekly-compactor",
  api: "cravfted-api",
  apiConfigPrefix: "cravfted-v1-",
  gateway: "cravfted-gateway",
  spendGuard: "cravfted-spend-guard",
  spendGuardAudience: "https://cravfted-spend-guard",
  spendGuardSubscription: "cravfted-budget-spend-guard",
  spendGuardRole: "cravftedSpendGuard",
  budgetAlerts: "cravfted-budget-alerts",
  imageRepository: "cravfted",
  postgresSecret: "cravfted-postgres-url",
  nestEmulator: "cravfted-nest-emulator",
  accounts: {
    nestApi: "cravfted-nest",
    eventLogCompactor: "cravfted-compactor",
    firebaseApiGateway: "cravfted-gateway",
    weeklyCompactorScheduler: "cravfted-compactor-scheduler",
    spendGuard: "cravfted-spend-guard",
    budgetAlertPush: "cravfted-budget-push",
  },
} as const;
