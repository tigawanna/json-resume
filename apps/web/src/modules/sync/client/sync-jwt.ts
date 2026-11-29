import { authService } from "@/services/auth";

let cached: { userId: string; token: string; expiresAtMs: number } | null = null;

function payloadExpMs({ token }: { token: string }): number | null {
  try {
    const segment = token.split(".")[1];
    if (!segment) return null;
    const padded = segment.replace(/-/g, "+").replace(/_/g, "/");
    const payload: unknown = JSON.parse(atob(padded));
    if (payload === null || typeof payload !== "object" || !("exp" in payload)) return null;
    return typeof payload.exp === "number" ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

/** Provider-neutral sync token, cached only for the current authenticated user. */
export async function getSyncAccessToken(): Promise<string | null> {
  const userId = authService.getSnapshot().user?.id;
  if (!userId) {
    cached = null;
    return null;
  }
  if (cached?.userId === userId && cached.expiresAtMs - 60_000 > Date.now()) return cached.token;

  const token = await authService.getIdToken();
  if (!token) {
    cached = null;
    return null;
  }
  const expiresAtMs = payloadExpMs({ token }) ?? Date.now() + 60_000;
  cached = { userId, token, expiresAtMs };
  return token;
}

export async function syncAuthHeaders({ extra }: { extra?: HeadersInit } = {}): Promise<Headers> {
  const headers = new Headers(extra);
  const token = await getSyncAccessToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  return headers;
}
