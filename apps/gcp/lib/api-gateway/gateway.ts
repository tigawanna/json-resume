import { readFile } from "node:fs/promises";
import * as gcp from "@pulumi/gcp";
import * as pulumi from "@pulumi/pulumi";
import type { GcpConfig } from "../config/index.js";
import type { ServiceAccounts } from "../iam/accounts.js";
import { transformOpenApi } from "./openapi.js";

export async function createGateway({
  config,
  accounts,
  nestService,
  nestInvoker,
  provider,
  parent,
  dependsOn,
}: {
  config: GcpConfig;
  accounts: ServiceAccounts;
  nestService: gcp.cloudrunv2.Service;
  nestInvoker: gcp.cloudrunv2.ServiceIamBinding;
  provider: gcp.Provider;
  parent: pulumi.ComponentResource;
  dependsOn: pulumi.Resource[];
}) {
  const source = await readFile(config.apiSpecPath, "utf8");
  const api = new gcp.apigateway.Api(
    "api",
    {
      project: config.project,
      apiId: "ajr-api",
      displayName: "Agentic JSON Resume API",
      labels: { application: "agentic-json-resume", managedBy: "pulumi" },
    },
    { provider, parent, dependsOn },
  );

  const contents = pulumi
    .all([nestService.uri, config.firebaseProjectId])
    .apply(([uri, projectId]) => {
      const spec = transformOpenApi({
        source,
        config: { ...config, firebaseProjectId: projectId },
        backendAddress: uri,
      });
      return Buffer.from(spec, "utf8").toString("base64");
    });

  const apiConfig = new gcp.apigateway.ApiConfig(
    "api-config",
    {
      project: config.project,
      api: api.name,
      apiConfigIdPrefix: "ajr-v1-",
      displayName: "Agentic JSON Resume API v1",
      gatewayConfig: { backendConfig: { googleServiceAccount: accounts.gateway.email } },
      openapiDocuments: [{ document: { path: "gateway.openapi.yaml", contents } }],
    },
    { provider, parent, dependsOn: [...dependsOn, api, nestInvoker] },
  );

  const gateway = new gcp.apigateway.Gateway(
    "gateway",
    {
      project: config.project,
      region: config.region,
      gatewayId: "ajr-gateway",
      displayName: "Agentic JSON Resume Gateway",
      apiConfig: apiConfig.name,
      labels: { application: "agentic-json-resume", managedBy: "pulumi" },
    },
    { provider, parent, dependsOn: [apiConfig] },
  );

  return { api, apiConfig, gateway };
}
