/** Nest is mounted here. `/b` is the short alias. Strip before the hop. */
export const nestPrefixes = ["/bare-api", "/b"] as const;

/** Gateway-owned. Nest's own health would be `/bare-api/health`, not this. */
export const gatewayHealthPath = "/health";

export function nestUpstreamPath({ pathname, search }: { pathname: string; search: string }) {
  for (const prefix of nestPrefixes) {
    if (pathname === prefix || pathname.startsWith(`${prefix}/`)) {
      const rest = pathname.slice(prefix.length);
      const nestPathname = rest.length === 0 ? "/" : rest;
      return `${nestPathname}${search}`;
    }
  }
  return undefined;
}

export function hopContentType({ headers }: { headers: Readonly<Record<string, string>> }) {
  return headers["content-type"] ?? "application/octet-stream";
}
