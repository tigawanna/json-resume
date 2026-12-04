import * as GCP from "@alchemy.run/gcp";
import { adopt } from "alchemy/AdoptPolicy";
import * as Output from "alchemy/Output";
import * as Effect from "effect/Effect";
import { gatewayConfigIdFor } from "./gateway-config-id.ts";
import { ensureApiConfig } from "./gateway-config.ts";
import { ensureApiGatewayApi, ensureStreamingGateway } from "./gateway-gcloud.ts";
import { GATEWAY_ACCOUNT_ID, GATEWAY_API_ID, GATEWAY_BACKEND_AUDIENCE } from "./gateway-names.ts";
import { gatewayOpenApiYaml } from "./gateway-openapi.ts";
import NestApi from "./nest-api.ts";

/**
 * Cut 2: Firebase JWT at Google API Gateway, Google identity to Nest.
 * Do not import `gateway.ts` (learning Function). Api + Gateway: gcloud.
 */
export const firebaseGateway = Effect.gen(function* () {
  ensureApiGatewayApi();

  const gatewayRuntime = yield* GCP.IAM.ServiceAccount("GatewayRuntime", {
    accountId: GATEWAY_ACCOUNT_ID,
    displayName: "cravfted API Gateway → Nest",
  }).pipe(adopt(true));

  const nest = yield* NestApi;

  yield* GCP.IAM.Member("GatewayInvokesNest", {
    kind: "run.service",
    name: nest.name,
    role: "roles/run.invoker",
    member: Output.interpolate`serviceAccount:${gatewayRuntime.email}`,
  }).pipe(adopt(true));

  const published = Output.map(
    Output.all(nest.uri, gatewayRuntime.email),
    ([backendAddress, serviceAccountEmail]) => {
      if (backendAddress === undefined || backendAddress.length === 0) {
        throw new Error("NestApi.uri missing; cannot build Gateway OpenAPI");
      }
      if (serviceAccountEmail === undefined || serviceAccountEmail.length === 0) {
        throw new Error("GatewayRuntime.email missing; cannot create API config");
      }
      const contents = gatewayOpenApiYaml({
        backendAddress,
        serverUrl: GATEWAY_BACKEND_AUDIENCE,
      });
      const apiConfigId = gatewayConfigIdFor({ contents });
      ensureApiConfig({ apiConfigId, contents, serviceAccountEmail });
      const gatewayUrl = ensureStreamingGateway({ apiConfigId });
      return { contents, apiConfigId, gatewayUrl };
    },
  );

  const apiConfig = yield* GCP.ApiGateway.ApisConfig("FirebaseApiConfig", {
    api: GATEWAY_API_ID,
    apiConfigId: Output.map(published, (value) => value.apiConfigId),
    displayName: "CraVfted API v1",
    gatewayServiceAccount: gatewayRuntime.email,
    openapiDocuments: Output.map(published, (value) => [
      { document: { path: "gateway.openapi.yaml", contents: value.contents } },
    ]),
  }).pipe(adopt(true));

  return {
    nest,
    gatewayRuntime,
    apiConfig,
    gatewayUrl: Output.map(published, (value) => value.gatewayUrl),
  };
});
