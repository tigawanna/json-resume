import * as pulumi from "@pulumi/pulumi";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { API_GATEWAY_REGIONS, GCP_COMPUTE_REGION, GCP_GATEWAY_REGION, gcpNames } from "../names.js";
import {
  readBoolean,
  readHttpUrl,
  readHttpsUrl,
  readInteger,
  readNumber,
  readOptionalString,
  readPathPrefix,
  readString,
} from "./read.js";
import type { GcpConfig } from "./types.js";

export type { AuthProvider, GcpConfig } from "./types.js";

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

export function loadConfig(): GcpConfig {
  const config = new pulumi.Config("gcp");
  const authProvider = readString({ config, key: "authProvider", fallback: "firebase" });
  if (authProvider !== "firebase") {
    throw new Error("gcp:authProvider must be firebase");
  }
  const githubClientIdSecretName = readOptionalString({ config, key: "githubClientIdSecretName" });
  const githubClientSecretSecretName = readOptionalString({
    config,
    key: "githubClientSecretSecretName",
  });
  const observeAppKeySecretName = readOptionalString({ config, key: "observeAppKeySecretName" });
  const observeAppSecretSecretName = readOptionalString({
    config,
    key: "observeAppSecretSecretName",
  });
  validateSecretPair({
    firstName: "githubClientIdSecretName",
    secondName: "githubClientSecretSecretName",
    first: githubClientIdSecretName,
    second: githubClientSecretSecretName,
  });
  validateSecretPair({
    firstName: "observeAppKeySecretName",
    secondName: "observeAppSecretSecretName",
    first: observeAppKeySecretName,
    second: observeAppSecretSecretName,
  });
  const emulatorEndpoint = readOptionalString({ config, key: "emulatorEndpoint" });
  const firebaseAuthEmulatorHost = readOptionalString({
    config,
    key: "firebaseAuthEmulatorHost",
  });
  const budgetCurrency = readString({ config, key: "budgetCurrency", fallback: "USD" });
  if (!/^[A-Z]{3}$/.test(budgetCurrency))
    throw new Error("gcp:budgetCurrency must be a 3-letter code");
  const nestCpu = readString({ config, key: "nestCpu", fallback: "1" });
  if (!["1", "2", "4", "6", "8"].includes(nestCpu)) throw new Error("gcp:nestCpu is unsupported");

  return {
    project: readString({ config, key: "project" }),
    projectNumber: readOptionalString({ config, key: "projectNumber" }),
    region: readString({ config, key: "region", fallback: GCP_COMPUTE_REGION }),
    gatewayRegion: readGatewayRegion({ config }),
    emulatorEndpoint,
    nestImage: readString({ config, key: "nestImage" }),
    spendGuardImage: readString({ config, key: "spendGuardImage" }),
    firebaseProjectId: readString({ config, key: "firebaseProjectId" }),
    firebaseAuthEmulatorHost,
    authProvider,
    apiSpecPath: resolveSpecPath({
      value: readString({ config, key: "apiSpecPath", fallback: "./gateway.openapi.example.yaml" }),
    }),
    nestOpenApiPathPrefix: readPathPrefix({ config, key: "nestOpenApiPathPrefix" }),
    postgresSecretName: readString({
      config,
      key: "postgresSecretName",
      fallback: gcpNames.postgresSecret,
    }),
    gatewayBackendAudience: readString({
      config,
      key: "gatewayBackendAudience",
      fallback: gcpNames.nestApiAudience,
    }),
    githubClientIdSecretName,
    githubClientSecretSecretName,
    observeAppKeySecretName,
    observeAppSecretSecretName,
    serverUrl: emulatorEndpoint
      ? readHttpUrl({ config, key: "serverUrl" })
      : readHttpsUrl({ config, key: "serverUrl" }),
    frontendUrl: emulatorEndpoint
      ? readHttpUrl({ config, key: "frontendUrl" })
      : readHttpsUrl({ config, key: "frontendUrl" }),
    schedulerPaused: readBoolean({ config, key: "schedulerPaused", fallback: true }),
    schedulerSchedule: readString({ config, key: "schedulerSchedule", fallback: "0 3 * * 0" }),
    compactionDryRun: readBoolean({ config, key: "compactionDryRun", fallback: true }),
    budgetBillingAccount: readString({ config, key: "budgetBillingAccount" }),
    budgetAmount: readNumber({ config, key: "budgetAmount", fallback: 50, minimum: 0.01 }),
    budgetCurrency,
    spendGuardThreshold: readNumber({
      config,
      key: "spendGuardThreshold",
      fallback: 1,
      minimum: 0.01,
      maximum: 10,
    }),
    nestMaxInstances: readInteger({
      config,
      key: "nestMaxInstances",
      fallback: 2,
      minimum: 1,
      maximum: 100,
    }),
    nestConcurrency: readInteger({
      config,
      key: "nestConcurrency",
      fallback: 20,
      minimum: 1,
      maximum: 1000,
    }),
    nestCpu,
    nestMemory: readString({ config, key: "nestMemory", fallback: "512Mi" }),
    nestTimeoutSeconds: readInteger({
      config,
      key: "nestTimeoutSeconds",
      fallback: 300,
      minimum: 30,
      maximum: 600,
    }),
    postgresPoolMax: readInteger({
      config,
      key: "postgresPoolMax",
      fallback: 2,
      minimum: 1,
      maximum: 20,
    }),
    compactionTimeoutSeconds: readInteger({
      config,
      key: "compactionTimeoutSeconds",
      fallback: 300,
      minimum: 60,
      maximum: 1800,
    }),
  };
}

function readGatewayRegion({ config }: { config: pulumi.Config }) {
  const value = readString({ config, key: "gatewayRegion", fallback: GCP_GATEWAY_REGION });
  if (!new Set<string>(API_GATEWAY_REGIONS).has(value)) {
    throw new Error(`gcp:gatewayRegion must be one of ${API_GATEWAY_REGIONS.join(", ")}`);
  }
  return value;
}

function resolveSpecPath({ value }: { value: string }) {
  return path.isAbsolute(value) ? value : path.resolve(packageRoot, value);
}

function validateSecretPair({
  firstName,
  secondName,
  first,
  second,
}: {
  firstName: string;
  secondName: string;
  first?: string;
  second?: string;
}) {
  if (Boolean(first) !== Boolean(second)) {
    throw new Error(`gcp:${firstName} and gcp:${secondName} must be configured together`);
  }
}
