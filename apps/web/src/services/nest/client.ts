import { NEST_API_ORIGIN } from "@/lib/env/client-env";
import { authService } from "@/services/auth";
import { client } from "./generated/.kubb/client";

client.setConfig({
  baseURL: `${NEST_API_ORIGIN}/api`,
  credentials: "omit",
});

client.interceptors.request.use(async (request) => {
  if (typeof window === "undefined") return request;
  const token = await authService.getIdToken();
  if (token) request.headers.Authorization = `Bearer ${token}`;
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
