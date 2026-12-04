/**
 * Web: `VITE_NEST_API_URL` is the origin (no slash). Kubb uses
 * `${origin}/api`. Sync uses `${origin}/api/sync/...`. Nest global prefix
 * is `api`; `/health` and `/ready` are excluded. Do not strip `/api`.
 */
export const nestApiPrefix = "/api";

/** Function-only. Nest liveness is GET /health (forwarded). */
export const gatewayHealthPath = "/gw/health";

export function nestUpstreamPath({ pathname, search }: { pathname: string; search: string }) {
  if (pathname === "/health" || pathname === "/ready") {
    return `${pathname}${search}`;
  }
  if (pathname === nestApiPrefix || pathname.startsWith(`${nestApiPrefix}/`)) {
    return `${pathname}${search}`;
  }
  return undefined;
}

export function hopContentType({ headers }: { headers: Readonly<Record<string, string>> }) {
  return headers["content-type"] ?? "application/octet-stream";
}
