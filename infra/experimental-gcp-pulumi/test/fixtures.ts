import type { SpendGuardConfig } from "@repo/gcp-runtime/config.js";
import type { GcpConfig } from "../lib/config/index.js";
import { GCP_COMPUTE_REGION, GCP_GATEWAY_REGION, gcpNames } from "../lib/names.js";

export const gcpConfig: GcpConfig = {
  project: "test-project",
  projectNumber: undefined,
  region: GCP_COMPUTE_REGION,
  gatewayRegion: GCP_GATEWAY_REGION,
  nestImage: `${GCP_COMPUTE_REGION}-docker.pkg.dev/test-project/${gcpNames.imageRepository}/nest@sha256:nest`,
  spendGuardImage: `${GCP_COMPUTE_REGION}-docker.pkg.dev/test-project/${gcpNames.imageRepository}/spend-guard@sha256:guard`,
  firebaseProjectId: "test-firebase",
  authProvider: "firebase",
  apiSpecPath: "/tmp/gateway.openapi.yaml",
  nestOpenApiPathPrefix: "/api",
  postgresSecretName: gcpNames.postgresSecret,
  secretVersion: "latest",
  apiGatewayEnabled: true,
  gatewayBackendAudience: gcpNames.nestApiAudience,
  serverUrl: "https://api.example.com",
  frontendUrl: "https://example.com",
  schedulerPaused: true,
  schedulerSchedule: "0 3 * * 0",
  compactionDryRun: true,
  budgetBillingAccount: "ABC123",
  budgetAmount: 50,
  budgetCurrency: "USD",
  spendGuardThreshold: 1,
  nestMaxInstances: 2,
  nestConcurrency: 20,
  nestCpu: "1",
  nestMemory: "512Mi",
  nestTimeoutSeconds: 300,
  postgresPoolMax: 2,
  compactionTimeoutSeconds: 300,
  compactionMaxUsers: 100,
  compactionMaxEventsPerUser: 5000,
  compactionTimeBudgetMs: 120_000,
};

export const pulumiConfig = {
  "gcp:project": gcpConfig.project,
  "gcp:region": gcpConfig.region,
  "cravfted:gatewayRegion": gcpConfig.gatewayRegion,
  "cravfted:nestImage": gcpConfig.nestImage,
  "cravfted:spendGuardImage": gcpConfig.spendGuardImage,
  "cravfted:firebaseProjectId": gcpConfig.firebaseProjectId,
  "cravfted:authProvider": gcpConfig.authProvider,
  "cravfted:apiSpecPath": "./gateway.openapi.example.yaml",
  "cravfted:serverUrl": gcpConfig.serverUrl,
  "cravfted:frontendUrl": gcpConfig.frontendUrl,
  "cravfted:schedulerPaused": "true",
  "cravfted:compactionDryRun": "true",
  "cravfted:budgetBillingAccount": gcpConfig.budgetBillingAccount,
  "cravfted:budgetAmount": String(gcpConfig.budgetAmount),
  "cravfted:budgetCurrency": gcpConfig.budgetCurrency,
  "cravfted:spendGuardThreshold": String(gcpConfig.spendGuardThreshold),
};

export const spendGuardConfig: SpendGuardConfig = {
  port: 8080,
  project: "test-project",
  nestApiService: `projects/test-project/locations/us-central1/services/${gcpNames.nestApi}`,
  weeklyCompactorJob: `projects/test-project/locations/us-central1/jobs/${gcpNames.weeklyCompactor}`,
  budgetId: "budget-id",
  billingAccountId: "ABC123",
  expectedSubscription: `projects/test-project/subscriptions/${gcpNames.spendGuardSubscription}`,
  pushServiceAccount: `${gcpNames.accounts.budgetAlertPush}@test-project.iam.gserviceaccount.com`,
  pushAudience: gcpNames.spendGuardAudience,
  threshold: 1,
  currencyCode: "USD",
};

export function budgetEnvelope({
  threshold = 1,
  currencyCode = "USD",
}: {
  threshold?: number | null;
  currencyCode?: string;
} = {}) {
  const payload = Buffer.from(
    JSON.stringify({
      budgetDisplayName: "Test budget",
      ...(threshold === null ? {} : { alertThresholdExceeded: threshold }),
      costAmount: 51,
      budgetAmount: 50,
      currencyCode,
    }),
    "utf8",
  ).toString("base64");
  return JSON.stringify({
    subscription: spendGuardConfig.expectedSubscription,
    message: {
      data: payload,
      attributes: {
        billingAccountId: spendGuardConfig.billingAccountId,
        budgetId: spendGuardConfig.budgetId,
        schemaVersion: "1.0",
      },
    },
  });
}
