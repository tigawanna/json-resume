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
  apiSpecPath: string;
  nestOpenApiPathPrefix?: string;
  postgresSecretName: string;
  gatewayBackendAudience: string;
  githubClientIdSecretName?: string;
  githubClientSecretSecretName?: string;
  observeAppKeySecretName?: string;
  observeAppSecretSecretName?: string;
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
};
