export type AuthProvider = "firebase";

export type GcpConfig = {
  project: string;
  projectNumber?: string;
  region: string;
  gatewayRegion: string;
  emulatorEndpoint?: string;
  /** Digest of the Nest image. Used by the HTTP Cloud Run service and the compactor job. */
  nestImage: string;
  spendGuardImage: string;
  firebaseProjectId: string;
  firebaseAuthEmulatorHost?: string;
  authProvider: AuthProvider;
  /** Nest OpenAPI JSON from `pnpm --filter nest openapi:export` (`infra/gcp/nest.openapi.json`). */
  apiSpecPath: string;
  nestOpenApiPathPrefix?: string;
  postgresSecretName: string;
  /** Secret Manager version for Nest secrets. Default `latest`. */
  secretVersion: string;
  gatewayBackendAudience: string;
  observeAppKeySecretName?: string;
  observeAppSecretSecretName?: string;
  /** After a spend trip, set false so a later `pulumi up` does not re-enable Gateway. */
  apiGatewayEnabled: boolean;
  serverUrl: string;
  frontendUrl: string;
  schedulerPaused: boolean;
  schedulerSchedule: string;
  compactionDryRun: boolean;
  budgetBillingAccount: string;
  budgetAmount: number;
  budgetCurrency: string;
  spendGuardThreshold: number;
  nestMaxInstances: number;
  nestConcurrency: number;
  nestCpu: string;
  nestMemory: string;
  nestTimeoutSeconds: number;
  postgresPoolMax: number;
  compactionTimeoutSeconds: number;
  compactionMaxUsers: number;
  compactionMaxEventsPerUser: number;
  compactionTimeBudgetMs: number;
  compactionAlertEmail?: string;
};
