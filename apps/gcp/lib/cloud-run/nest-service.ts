import * as gcp from "@pulumi/gcp";
import type * as pulumi from "@pulumi/pulumi";
import type { GcpConfig } from "../config/index.js";
import type { ServiceAccounts } from "../iam/accounts.js";
import { nestEnvironment } from "./environment.js";

const labels = { application: "agentic-json-resume", component: "nest", managedBy: "pulumi" };

export function createNestService({
  config,
  accounts,
  provider,
  parent,
  dependsOn,
}: {
  config: GcpConfig;
  accounts: ServiceAccounts;
  provider: gcp.Provider;
  parent: pulumi.ComponentResource;
  dependsOn: pulumi.Resource[];
}) {
  const service = new gcp.cloudrunv2.Service(
    "nest",
    {
      project: config.project,
      location: config.region,
      name: "ajr-nest",
      // API Gateway cannot reach internal-only Cloud Run ingress; IAM keeps Nest private.
      ingress: "INGRESS_TRAFFIC_ALL",
      customAudiences: [config.gatewayBackendAudience],
      labels,
      template: {
        serviceAccount: accounts.nest.email,
        executionEnvironment: "EXECUTION_ENVIRONMENT_GEN2",
        maxInstanceRequestConcurrency: config.nestConcurrency,
        timeout: `${config.nestTimeoutSeconds}s`,
        scaling: { minInstanceCount: 0, maxInstanceCount: config.nestMaxInstances },
        containers: [
          {
            name: "nest",
            image: config.nestImage,
            ports: { containerPort: 8080 },
            envs: [
              ...nestEnvironment({ config }),
              { name: "GATEWAY_SERVICE_ACCOUNT_EMAIL", value: accounts.gateway.email },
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

  const invoker = new gcp.cloudrunv2.ServiceIamBinding(
    "nest-gateway-invoker",
    {
      project: config.project,
      location: config.region,
      name: service.name,
      role: "roles/run.invoker",
      members: [accounts.gateway.member],
    },
    { provider, parent, dependsOn: [service] },
  );

  return { service, invoker };
}
