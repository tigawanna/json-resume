import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { transformOpenApi } from "../../../experimental-gcp-pulumi/lib/api-gateway/openapi.ts";
import {
  FIREBASE_PROJECT_ID,
  GATEWAY_BACKEND_AUDIENCE,
  NEST_OPENAPI_PATH_PREFIX,
  NEST_TIMEOUT_SECONDS,
} from "./gateway-names.ts";

const packageRoot = fileURLToPath(new URL("../../", import.meta.url));
const pulumiRoot = fileURLToPath(new URL("../../../experimental-gcp-pulumi/", import.meta.url));

/** Nest Swagger JSON if exported; otherwise the tiny example spec. */
export function nestOpenApiSource() {
  const generated = `${packageRoot}nest.openapi.json`;
  const example = `${pulumiRoot}gateway.openapi.example.yaml`;
  const path = existsSync(generated) ? generated : example;
  return { path, source: readFileSync(path, "utf8") };
}

export function gatewayOpenApiYaml({
  backendAddress,
  serverUrl,
}: {
  backendAddress: string;
  serverUrl: string;
}) {
  const { source } = nestOpenApiSource();
  return transformOpenApi({
    source,
    backendAddress,
    config: {
      serverUrl,
      firebaseProjectId: FIREBASE_PROJECT_ID,
      gatewayBackendAudience: GATEWAY_BACKEND_AUDIENCE,
      nestTimeoutSeconds: NEST_TIMEOUT_SECONDS,
      nestOpenApiPathPrefix: NEST_OPENAPI_PATH_PREFIX,
      authProvider: "firebase",
    },
  });
}
