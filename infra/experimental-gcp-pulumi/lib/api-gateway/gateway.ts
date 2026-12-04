import * as gcp from "@pulumi/gcp";
import * as pulumi from "@pulumi/pulumi";
import { readFile } from "node:fs/promises";
import type { GcpConfig } from "../config/index.js";
import type { RuntimeIdentities } from "../iam/accounts.js";
import { cravftedLabels, gcpNames } from "../names.js";
import { transformOpenApi } from "./openapi.js";

/**
 * Public HTTPS front door. Validates Firebase ID tokens, then calls Nest Cloud
 * Run with a Google identity token. Premium/waitlist/admin stay in Nest.
 *
 * `gatewayUrl` stack output is `VITE_NEST_API_URL`. The web app is Hosting, not
 * this Gateway. Region is `gatewayRegion` (not Nest's Frankfurt region): API
 * Gateway is not available in europe-west3.
 */
export async function createFirebaseApiGateway({
  config,
  identities,
  nestApiService,
  nestApiInvoker,
  provider,
  parent,
  dependsOn,
}: {
  config: GcpConfig;
  identities: RuntimeIdentities;
  nestApiService: gcp.cloudrunv2.Service;
  nestApiInvoker: gcp.cloudrunv2.ServiceIamBinding;
  provider: gcp.Provider;
  parent: pulumi.ComponentResource;
  dependsOn: pulumi.Resource[];
}) {
  const source = await readFile(config.apiSpecPath, "utf8");
  const api = new gcp.apigateway.Api(
    "firebase-api",
    {
      project: config.project,
      apiId: gcpNames.api,
      displayName: "CraVfted API",
      labels: cravftedLabels(),
    },
    { provider, parent, dependsOn },
  );

  const contents = pulumi
    .all([nestApiService.uri, config.firebaseProjectId])
    .apply(([uri, projectId]) => {
      const spec = transformOpenApi({
        source,
        config: { ...config, firebaseProjectId: projectId },
        backendAddress: uri,
      });
      return Buffer.from(spec, "utf8").toString("base64");
    });

  const apiConfig = new gcp.apigateway.ApiConfig(
    "firebase-api-config",
    {
      project: config.project,
      api: api.name,
      apiConfigIdPrefix: gcpNames.apiConfigPrefix,
      displayName: "CraVfted API v1",
      gatewayConfig: {
        backendConfig: { googleServiceAccount: identities.firebaseApiGateway.email },
      },
      openapiDocuments: [{ document: { path: "gateway.openapi.yaml", contents } }],
    },
    { provider, parent, dependsOn: [...dependsOn, api, nestApiInvoker] },
  );

  // Streaming (SSE) is set at create time (`streamingMode`). Pulumi GCP 10.x
  // cannot set it; after first apply, recreate with
  // `gcloud api-gateway gateways create ... --enable-streaming` if tokens buffer.
  const gateway = new gcp.apigateway.Gateway(
    "firebase-api-gateway",
    {
      project: config.project,
      region: config.gatewayRegion,
      gatewayId: gcpNames.gateway,
      displayName: "CraVfted Gateway",
      apiConfig: apiConfig.name,
      labels: cravftedLabels(),
    },
    { provider, parent, dependsOn: [apiConfig] },
  );

  return { api, apiConfig, gateway };
}
