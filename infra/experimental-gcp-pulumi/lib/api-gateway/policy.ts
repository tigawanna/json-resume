/** Method+path pairs that skip Firebase at the Gateway. Nest still authorizes. */
export const HTTP_METHODS = ["get", "post", "put", "patch", "delete", "head", "options"] as const;

export const PUBLIC_OPERATIONS = new Set([
  "get /health",
  "get /ready",
  "get /api/docs",
  "get /api/docs-json",
  "post /api/waitlist",
  "get /api/public-resumes/{id}",
]);

export const REQUIRED_PUBLIC_OPERATIONS = [
  { route: "/health", method: "get" },
  { route: "/ready", method: "get" },
  { route: "/api/docs", method: "get" },
  { route: "/api/docs-json", method: "get" },
] as const;

/** Nest SSE chat. Excluded from Swagger; Gateway still has to list them to route. */
export const NEST_AI_OPERATIONS = [
  { route: "/api/ai/dashboard-assistant", method: "post" },
  { route: "/api/ai/event-sourced-resume-tailor", method: "post" },
] as const;
