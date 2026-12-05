import { authService } from "@/services/auth";
import type { FetchConnectionOptions } from "@tanstack/ai-client";

/** SSE fetch options for Nest AI. Gateway requires a Firebase bearer; cookies are not enough. */
export async function nestAiSseOptions(): Promise<FetchConnectionOptions> {
  const headers: Record<string, string> = {};
  const token = await authService.getIdToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  return { credentials: "include", headers };
}
