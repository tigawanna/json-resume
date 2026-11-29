import { NEST_API_ORIGIN } from "@/lib/env/client-env";
import { authService } from "@/services/auth";
import { createIsomorphicFn } from "@tanstack/react-start";
import { client } from "./generated/.kubb/client";

const usesBearerAuth = authService.provider === "firebase";

client.setConfig({
  // OpenAPI paths omit Nest's global prefix. Better Auth uses the same origin
  // and appends /api/auth itself.
  baseURL: `${NEST_API_ORIGIN}/api`,
  credentials: usesBearerAuth ? "omit" : "include",
});

client.interceptors.request.use(async (request) => {
  if (usesBearerAuth) {
    if (typeof window !== "undefined") {
      const token = await authService.getIdToken();
      if (token) request.headers.Authorization = `Bearer ${token}`;
    }
    return request;
  }

  // Browser fetch sends the Better Auth cookie through credentials. SSR fetch has
  // no cookie jar, so forward the incoming request's cookie to Nest explicitly.
  const cookie = await serverRequestCookie();
  if (cookie) request.headers.Cookie = cookie;
  return request;
});

export * from "./generated/clients/admin";
export * from "./generated/clients/auth";
export * from "./generated/clients/credits";
export * from "./generated/clients/github";
export * from "./generated/clients/legacyImport";
export * from "./generated/clients/publicResumes";
export * from "./generated/clients/sync";
export * from "./generated/clients/waitlist";

const serverRequestCookie = createIsomorphicFn()
  .server(async () => {
    const { getRequestHeaders } = await import("@tanstack/react-start/server");
    try {
      return getRequestHeaders().get("cookie") ?? undefined;
    } catch {
      return undefined;
    }
  })
  .client(() => undefined);
