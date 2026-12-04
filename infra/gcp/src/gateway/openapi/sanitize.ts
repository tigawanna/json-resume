/** API Gateway OpenAPI 3.0 — Nest Swagger emits 3.1 (`propertyNames`, …). */

const DROP = new Set(["propertyNames", "unevaluatedProperties", "prefixItems"]);

const HTTP_METHODS = ["get", "post", "put", "patch", "delete", "head", "options"] as const;

export function stripOpenApi31ForGateway({ value }: { value: unknown }): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => stripOpenApi31ForGateway({ value: item }));
  }
  if (typeof value !== "object" || value === null) return value;
  const out: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value)) {
    if (DROP.has(key)) continue;
    out[key] = stripOpenApi31ForGateway({ value: child });
  }
  return out;
}

/** Gateway requires `{id}` to appear on each operation as `in: path`. */
export function ensurePathParameters({ paths }: { paths: Record<string, unknown> }) {
  for (const [route, value] of Object.entries(paths)) {
    const names = [...route.matchAll(/\{([^}]+)\}/g)].map((match) => match[1]);
    if (names.length === 0) continue;
    if (!isRecord(value)) continue;
    for (const method of HTTP_METHODS) {
      const operation = value[method];
      if (!isRecord(operation)) continue;
      const params = Array.isArray(operation.parameters) ? [...operation.parameters] : [];
      for (const name of names) {
        const present = params.some((param) => {
          if (!isRecord(param)) return false;
          return param.name === name && param.in === "path";
        });
        if (!present) {
          params.push({ name, in: "path", required: true, schema: { type: "string" } });
        }
      }
      operation.parameters = params;
    }
  }
}

/**
 * ESP maps JSON requestBody to protobuf field `body`. Arrays
 * (`OutboundEventBatchDto`) fail: "body must be a non-repeated message".
 * Gateway still forwards the raw HTTP body; Nest validates.
 */
export function opaqueJsonRequestBodies({ paths }: { paths: Record<string, unknown> }) {
  for (const value of Object.values(paths)) {
    if (!isRecord(value)) continue;
    for (const method of HTTP_METHODS) {
      const operation = value[method];
      if (!isRecord(operation)) continue;
      const body = operation.requestBody;
      if (!isRecord(body)) continue;
      const content = body.content;
      if (!isRecord(content)) continue;
      for (const media of Object.values(content)) {
        if (!isRecord(media)) continue;
        media.schema = { type: "object" };
      }
    }
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
