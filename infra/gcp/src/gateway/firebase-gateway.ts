import * as GCP from "@alchemy.run/gcp";
import { adopt } from "alchemy/AdoptPolicy";
import * as Output from "alchemy/Output";
import * as Effect from "effect/Effect";
import NestApi from "../nest/nest-api.ts";
import { gatewayConfigIdFor } from "./config-id.ts";
import { ensureApiConfig } from "./config.ts";
import { ensureApiGatewayApi } from "./gcloud.ts";
import { GATEWAY_ACCOUNT_ID, GATEWAY_API_ID, GATEWAY_BACKEND_AUDIENCE } from "./names.ts";
import { gatewayOpenApiYaml } from "./openapi/spec.ts";
import { ensureStreamingGateway } from "./streaming-gateway.ts";

async function publishGateway({
  backendAddress,
  serviceAccountEmail,
}: {
  backendAddress: string | undefined;
  serviceAccountEmail: string | undefined;
}) {
  if (!backendAddress) throw new Error("NestApi.uri missing; cannot build Gateway OpenAPI");
  if (!serviceAccountEmail) throw new Error("GatewayRuntime.email missing; cannot create config");
  const contents = gatewayOpenApiYaml({ backendAddress, serverUrl: GATEWAY_BACKEND_AUDIENCE });
  const apiConfigId = gatewayConfigIdFor({ contents });
  await ensureApiGatewayApi();
  await ensureApiConfig({ apiConfigId, contents, serviceAccountEmail });
  const gatewayUrl = await ensureStreamingGateway({ apiConfigId });
  return { contents, apiConfigId, gatewayUrl };
}

/**
 * Cut 2: Firebase JWT at Google API Gateway, Google identity to Nest.
 * Ownership: gcloud owns the parent Api and the Gateway (no Alchemy resource;
 * `pnpm --filter @repo/gcp gateway:destroy` removes them). Alchemy owns each
 * hashed config through `FirebaseApiConfig` and deletes the previous one.
 */
export const firebaseGateway = Effect.gen(function* () {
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

  const published = Output.mapEffect(
    ([backendAddress, serviceAccountEmail]: [string | undefined, string]) =>
      Effect.promise(() => publishGateway({ backendAddress, serviceAccountEmail })),
  )(Output.all(nest.uri, gatewayRuntime.email));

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
