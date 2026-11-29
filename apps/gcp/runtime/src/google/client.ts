import type { GoogleAuth } from "google-auth-library";

export type GoogleRequest = {
  url: string;
  method: "GET" | "POST" | "PATCH";
  params?: Record<string, string>;
  data?: unknown;
};

export type GoogleApiClient = {
  request(options: GoogleRequest): Promise<{ data: unknown }>;
};

export function createGoogleApiClient({ auth }: { auth: GoogleAuth }): GoogleApiClient {
  return { request: (options) => auth.request(options) };
}
