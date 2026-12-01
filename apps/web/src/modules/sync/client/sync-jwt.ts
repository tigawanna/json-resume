import { authService } from "@/services/auth";

let cached: { userId: string; token: string; expiresAtMs: number } | null = null;

/** Provider-neutral sync token, cached only for the current authenticated user. */
export async function getSyncAccessToken(): Promise<string | null> {
  const userId = authService.getSnapshot().user?.id;
  if (!userId) {
    cached = null;
    return null;
  }
  if (cached?.userId === userId && cached.expiresAtMs - 60_000 > Date.now()) return cached.token;

  // Firebase reports the expiry; decoding the JWT payload by hand is neither
  // needed nor trustworthy here.
  const result = await authService.getTokenResult();
  if (!result) {
    cached = null;
    return null;
  }
  cached = { userId, token: result.token, expiresAtMs: result.expiresAtMs };
  return result.token;
}

export async function syncAuthHeaders({ extra }: { extra?: HeadersInit } = {}): Promise<Headers> {
  const headers = new Headers(extra);
  const token = await getSyncAccessToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  return headers;
}
