import * as gcp from "@pulumi/gcp";
import type { GcpConfig } from "../config/index.js";

/** Real GCP, or Floci when `cravfted:emulatorEndpoint` is set (Nest-only smoke). */
export function createProvider({ config }: { config: GcpConfig }) {
  const base = config.emulatorEndpoint?.replace(/\/$/, "");
  if (!base) return new gcp.Provider("gcp", { project: config.project, region: config.region });

  return new gcp.Provider("gcp", {
    project: config.project,
    region: config.region,
    accessToken: "floci-local",
    apiGatewayCustomEndpoint: `${base}/v1/`,
    artifactRegistryCustomEndpoint: `${base}/v1/`,
    billingBudgetsCustomEndpoint: `${base}/v1/`,
    cloudBillingCustomEndpoint: `${base}/v1/`,
    cloudResourceManagerCustomEndpoint: `${base}/v1/`,
    cloudRunV2CustomEndpoint: `${base}/v2/`,
    computeCustomEndpoint: `${base}/v1/`,
    cloudSchedulerCustomEndpoint: `${base}/v1/`,
    coreBillingCustomEndpoint: `${base}/v1/`,
    iamCredentialsCustomEndpoint: `${base}/v1/`,
    iamCustomEndpoint: `${base}/v1/`,
    pubsubCustomEndpoint: `${base}/v1/`,
    secretManagerCustomEndpoint: `${base}/v1/`,
    serviceManagementCustomEndpoint: `${base}/v1/`,
    serviceUsageCustomEndpoint: `${base}/v1/`,
  });
}
