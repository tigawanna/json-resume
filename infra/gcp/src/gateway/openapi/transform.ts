import { parse, stringify } from "yaml";
import {
  HTTP_METHODS,
  NEST_AI_OPERATIONS,
  PUBLIC_OPERATIONS,
  REQUIRED_PUBLIC_OPERATIONS,
} from "./policy.ts";
import {
  ensurePathParameters,
  opaqueJsonRequestBodies,
  stripOpenApi31ForGateway,
} from "./sanitize.ts";

/** Nest OpenAPI → Gateway spec: Firebase security, `/api` prefix, Nest backend. */
export type GatewayOpenApiConfig = {
  serverUrl: string;
  firebaseProjectId: string;
  gatewayBackendAudience: string;
  nestTimeoutSeconds: number;
  nestOpenApiPathPrefix?: string;
};

export function transformOpenApi({
  source,
  config,
  backendAddress,
}: {
  source: string;
  config: GatewayOpenApiConfig;
  backendAddress: string;
}) {
  const parsed: unknown = parse(source);
  const document = requireRecord({ value: parsed, label: "OpenAPI document" });
  const paths = normalizePaths({ document, config });
  document.paths = paths;
  document.servers = [{ url: config.serverUrl }];
  document.security = [{ firebase: [] }];
  document["x-google-endpoints"] = [{ name: new URL(config.serverUrl).host, allowCors: true }];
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
      if (
        typeof operationRecord.operationId !== "string" ||
        operationRecord.operationId.length === 0
      ) {
        operationRecord.operationId = `${method}${route.replace(/[^A-Za-z0-9]+/g, "_")}`;
      }
      operationRecord.security = PUBLIC_OPERATIONS.has(`${method} ${route}`)
        ? []
        : [{ firebase: [] }];
    }
    pathItem.options = corsOperation({ route });
    paths[route] = pathItem;
  }

  ensurePathParameters({ paths });
  opaqueJsonRequestBodies({ paths });
  document.openapi = "3.0.3";
  return stringify(stripOpenApi31ForGateway({ value: document }));
}

function normalizePaths({
  document,
  config,
}: {
  document: Record<string, unknown>;
  config: GatewayOpenApiConfig;
}) {
  const source = requireRecord({ value: document.paths, label: "OpenAPI paths" });
  const prefix = config.nestOpenApiPathPrefix?.replace(/\/$/, "");
  const apiRoot = prefix || "/api";
  const paths: Record<string, unknown> = {};

  for (const [sourceRoute, value] of Object.entries(source)) {
    const prefixed =
      prefix && !sourceRoute.startsWith(`${prefix}/`) ? `${prefix}${sourceRoute}` : sourceRoute;
    const route = prefixed.length > 1 && prefixed.endsWith("/") ? prefixed.slice(0, -1) : prefixed;
    if (paths[route] !== undefined && route !== prefixed) continue;
    if (route === `${apiRoot}/test-users` || route.startsWith(`${apiRoot}/test-users/`)) continue;
    if (route === `${apiRoot}/auth` || route.startsWith(`${apiRoot}/auth/`)) continue;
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
    api_key: { type: "apiKey", name: "key", in: "query" },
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

function corsOperation({ route }: { route: string }) {
  const headers = {
    "Access-Control-Allow-Origin": { schema: { type: "string" } },
    "Access-Control-Allow-Methods": { schema: { type: "string" } },
    "Access-Control-Allow-Headers": { schema: { type: "string" } },
    "Access-Control-Allow-Credentials": { schema: { type: "string" } },
    "Access-Control-Max-Age": { schema: { type: "string" } },
  };
  return {
    operationId: `cors${route.replace(/[^A-Za-z0-9]+/g, "_")}`,
    security: [],
    "x-google-backend": "nest-api",
    responses: { "204": { description: "CORS preflight", headers } },
  };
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
