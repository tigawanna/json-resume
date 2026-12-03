import * as GCP from "@alchemy.run/gcp";
import { adopt } from "alchemy/AdoptPolicy";
import * as Output from "alchemy/Output";
import * as Effect from "effect/Effect";
import { ensureApiGatewayApi, ensureStreamingGateway } from "./gateway-gcloud.ts";
import {
  GATEWAY_ACCOUNT_ID,
  GATEWAY_API_ID,
  GATEWAY_BACKEND_AUDIENCE,
  GATEWAY_CONFIG_ID,
} from "./gateway-names.ts";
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

  const spec = Output.map(nest.uri, (backendAddress) => {
    if (backendAddress === undefined || backendAddress.length === 0) {
      throw new Error("NestApi.uri missing; cannot build Gateway OpenAPI");
    }
    return gatewayOpenApiYaml({
      backendAddress,
      serverUrl: GATEWAY_BACKEND_AUDIENCE,
    });
  });

  const apiConfig = yield* GCP.ApiGateway.ApisConfig("FirebaseApiConfig", {
    api: GATEWAY_API_ID,
    apiConfigId: GATEWAY_CONFIG_ID,
    displayName: "CraVfted API v1",
    gatewayServiceAccount: gatewayRuntime.email,
    openapiDocuments: Output.map(spec, (contents) => [
      { document: { path: "gateway.openapi.yaml", contents } },
    ]),
  }).pipe(adopt(true));

  const gatewayUrl = Output.map(apiConfig.apiConfigId, (apiConfigId) =>
    ensureStreamingGateway({ apiConfigId }),
  );

  return { nest, gatewayRuntime, apiConfig, gatewayUrl };
});
