import * as gcp from "@pulumi/gcp";
import type * as pulumi from "@pulumi/pulumi";
import type { GcpConfig } from "../config/index.js";
import type { RuntimeIdentities } from "../iam/accounts.js";
import { cravftedLabels, gcpNames } from "../names.js";
import { nestApiEnvironment } from "./environment.js";

/**
 * The product HTTP API: Cloud Run service `cravfted-nest` running `apps/nest`.
 * Default region is europe-west3 (Frankfurt), next to Neon AWS eu-central-1.
 *
 * Browsers never call this URL. API Gateway is the public origin. Ingress is
 * still `ALL` because API Gateway cannot reach internal-only Cloud Run; IAM
 * (`run.invoker` for the Gateway SA only) is what blocks stray `*.run.app`
 * callers.
 */
export function createNestApiService({
  config,
  identities,
  provider,
  parent,
  dependsOn,
}: {
  config: GcpConfig;
  identities: RuntimeIdentities;
  provider: gcp.Provider;
  parent: pulumi.ComponentResource;
  dependsOn: pulumi.Resource[];
}) {
  const service = new gcp.cloudrunv2.Service(
    "nest-api",
    {
      project: config.project,
      location: config.region,
      name: gcpNames.nestApi,
      ingress: "INGRESS_TRAFFIC_ALL",
      customAudiences: [config.gatewayBackendAudience],
      labels: cravftedLabels({ component: "nest-api" }),
      template: {
        serviceAccount: identities.nestApi.email,
        executionEnvironment: "EXECUTION_ENVIRONMENT_GEN2",
        maxInstanceRequestConcurrency: config.nestConcurrency,
        timeout: `${config.nestTimeoutSeconds}s`,
        scaling: { minInstanceCount: 0, maxInstanceCount: config.nestMaxInstances },
        containers: [
          {
            name: "nest-api",
            image: config.nestImage,
            ports: { containerPort: 8080 },
            envs: [
              ...nestApiEnvironment({ config }),
              { name: "GATEWAY_SERVICE_ACCOUNT_EMAIL", value: identities.firebaseApiGateway.email },
            ],
            resources: { limits: { cpu: config.nestCpu, memory: config.nestMemory } },
            startupProbe: {
              httpGet: { path: "/health", port: 8080 },
              periodSeconds: 5,
              timeoutSeconds: 2,
              failureThreshold: 24,
            },
            livenessProbe: {
              httpGet: { path: "/health", port: 8080 },
              periodSeconds: 10,
              timeoutSeconds: 2,
              failureThreshold: 3,
            },
          },
        ],
      },
    },
    { provider, parent, dependsOn },
  );

  const gatewayInvoker = new gcp.cloudrunv2.ServiceIamBinding(
    "nest-api-gateway-invoker",
    {
      project: config.project,
      location: config.region,
      name: service.name,
      role: "roles/run.invoker",
      members: [identities.firebaseApiGateway.member],
    },
    { provider, parent, dependsOn: [service] },
  );

  return { service, gatewayInvoker };
}
