import { parse, stringify } from "yaml";
import type { GcpConfig } from "../config/index.js";
import {
  HTTP_METHODS,
  NEST_AI_OPERATIONS,
  PUBLIC_OPERATIONS,
  REQUIRED_PUBLIC_OPERATIONS,
} from "./policy.js";

/** Nest OpenAPI → Gateway spec: Firebase security, `/api` prefix, Nest backend. */
export function transformOpenApi({
  source,
  config,
  backendAddress,
}: {
  source: string;
  config: GcpConfig;
  backendAddress: string;
}) {
  const parsed: unknown = parse(source);
  const document = requireRecord({ value: parsed, label: "OpenAPI document" });
  const paths = normalizePaths({ document, config });
  document.paths = paths;
  document.servers = [{ url: config.serverUrl }];
  document.security = [{ firebase: [] }];
  document.components = withFirebaseSecurity({
    document,
    firebaseProjectId: config.firebaseProjectId,
  });
  document["x-google-backend"] = "nest-api";
  document["x-google-api-management"] = {
    backends: {
      "nest-api": {
        address: backendAddress,
        jwtAudience: config.gatewayBackendAudience,
        pathTranslation: "APPEND_PATH_TO_ADDRESS",
        protocol: "http/1.1",
        deadline: config.nestTimeoutSeconds,
      },
    },
  };

  for (const { route, method } of [...REQUIRED_PUBLIC_OPERATIONS, ...NEST_AI_OPERATIONS]) {
    const pathItem = requireRecord({ value: paths[route] ?? {}, label: route });
    if (pathItem[method] === undefined)
      pathItem[method] = { responses: { "200": { description: "OK" } } };
    paths[route] = pathItem;
  }

  for (const [route, value] of Object.entries(paths)) {
    const pathItem = requireRecord({ value, label: route });
    for (const method of HTTP_METHODS) {
      const operation = pathItem[method];
      if (method === "options") continue;
      if (operation === undefined) continue;
      const operationRecord = requireRecord({ value: operation, label: `${route} ${method}` });
      operationRecord.security = PUBLIC_OPERATIONS.has(`${method} ${route}`)
        ? []
        : [{ firebase: [] }];
    }
    pathItem.options = corsOperation();
    paths[route] = pathItem;
  }

  return stringify(document);
}

function normalizePaths({
  document,
  config,
}: {
  document: Record<string, unknown>;
  config: GcpConfig;
}) {
  const source = requireRecord({ value: document.paths, label: "OpenAPI paths" });
  const prefix = config.nestOpenApiPathPrefix?.replace(/\/$/, "");
  const apiRoot = prefix || "/api";
  const paths: Record<string, unknown> = {};

  for (const [sourceRoute, value] of Object.entries(source)) {
    const route =
      prefix && !sourceRoute.startsWith(`${prefix}/`) ? `${prefix}${sourceRoute}` : sourceRoute;
    if (route === `${apiRoot}/test-users` || route.startsWith(`${apiRoot}/test-users/`)) continue;
    if (
      config.authProvider === "firebase" &&
      (route === `${apiRoot}/auth` || route.startsWith(`${apiRoot}/auth/`))
    ) {
      continue;
    }
    paths[route] = value;
  }
  return paths;
}

function withFirebaseSecurity({
  document,
  firebaseProjectId,
}: {
  document: Record<string, unknown>;
  firebaseProjectId: string;
}) {
  const components = requireRecord({
    value: document.components ?? {},
    label: "OpenAPI components",
  });
  components.securitySchemes = {
    firebase: {
      type: "oauth2",
      flows: { implicit: { authorizationUrl: "", scopes: {} } },
      "x-google-auth": {
        issuer: `https://securetoken.google.com/${firebaseProjectId}`,
        jwksUri:
          "https://www.googleapis.com/service_accounts/v1/metadata/x509/securetoken@system.gserviceaccount.com",
        audiences: [firebaseProjectId],
      },
    },
  };
  return components;
}

function corsOperation() {
  const headers = {
    "Access-Control-Allow-Origin": { schema: { type: "string" } },
    "Access-Control-Allow-Methods": { schema: { type: "string" } },
    "Access-Control-Allow-Headers": { schema: { type: "string" } },
    "Access-Control-Max-Age": { schema: { type: "string" } },
  };
  return { security: [], responses: { "204": { description: "CORS preflight", headers } } };
}

function requireRecord({
  value,
  label,
}: {
  value: unknown;
  label: string;
}): Record<string, unknown> {
  if (!isRecord(value)) throw new Error(`Expected ${label} to be an object`);
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
