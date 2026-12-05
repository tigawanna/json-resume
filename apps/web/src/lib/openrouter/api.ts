import type {
  OpenRouterCredits,
  OpenRouterCreditsResponse,
  OpenRouterKeyLimits,
  OpenRouterKeyResponse,
  OpenRouterModelData,
  OpenRouterModelEndpoint,
  OpenRouterModelEndpointsResponse,
  OpenRouterModelsResponse,
} from "@/lib/openrouter/types";

const BASE_URL = "https://openrouter.ai/api/v1";

/** OpenRouter rejects browser calls without a site referer. */
function openRouterHeaders(extra?: Record<string, string>): Record<string, string> {
  const origin =
    typeof window === "undefined" ? "https://crafted.tigawanna.vip" : window.location.origin;
  return {
    "HTTP-Referer": origin,
    "X-Title": "CraVfted",
    ...extra,
  };
}

export async function fetchOpenRouterModels(): Promise<OpenRouterModelData[]> {
  const res = await fetch(`${BASE_URL}/models`, { headers: openRouterHeaders() });
  if (!res.ok) throw new Error(`Failed to fetch OpenRouter models: ${res.status}`);
  const json = (await res.json()) as OpenRouterModelsResponse;
  return json.data;
}

export async function fetchOpenRouterModelEndpoints(
  modelId: string,
): Promise<OpenRouterModelEndpoint[]> {
  const path = modelId.split("/").map(encodeURIComponent).join("/");
  const res = await fetch(`${BASE_URL}/models/${path}/endpoints`, { headers: openRouterHeaders() });
  if (res.status === 404) return [];
  if (!res.ok) throw new Error(`Failed to fetch providers for ${modelId}: ${res.status}`);
  const json = (await res.json()) as OpenRouterModelEndpointsResponse;
  return json.data.endpoints;
}

/** One cheap completion so a saved key and model can be checked before a real chat. */
export async function pingOpenRouter({
  apiKey,
  model,
}: {
  apiKey: string;
  model: string;
}): Promise<string> {
  const res = await fetch(`${BASE_URL}/chat/completions`, {
    method: "POST",
    headers: openRouterHeaders({
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    }),
    body: JSON.stringify({
      model,
      messages: [{ role: "user", content: "Reply with exactly: pong" }],
      max_tokens: 16,
    }),
  });
  let json: {
    error?: { message?: string };
    choices?: Array<{ message?: { content?: string } }>;
  } = {};
  try {
    json = (await res.json()) as typeof json;
  } catch (err: unknown) {
    if (!res.ok) throw new Error(`OpenRouter returned ${res.status}`);
    throw err;
  }
  if (res.status === 401) throw new Error("Invalid API key");
  if (!res.ok) throw new Error(json.error?.message ?? `OpenRouter returned ${res.status}`);
  const text = json.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error("OpenRouter returned an empty reply");
  return text;
}

export async function fetchOpenRouterCredits(apiKey: string): Promise<OpenRouterCredits> {
  const res = await fetch(`${BASE_URL}/credits`, {
    headers: openRouterHeaders({ Authorization: `Bearer ${apiKey}` }),
  });
  if (res.status === 401) throw new Error("Invalid API key");
  if (!res.ok) throw new Error(`Failed to fetch credits: ${res.status}`);
  const json = (await res.json()) as OpenRouterCreditsResponse;
  return json.data;
}

/** Spend caps on this key. Account credits can still be left when one of these is spent. */
export async function fetchOpenRouterKeyLimits(apiKey: string): Promise<OpenRouterKeyLimits> {
  const res = await fetch(`${BASE_URL}/key`, {
    headers: openRouterHeaders({ Authorization: `Bearer ${apiKey}` }),
  });
  if (res.status === 401) throw new Error("Invalid API key");
  if (!res.ok) throw new Error(`Failed to fetch key limits: ${res.status}`);
  const json = (await res.json()) as OpenRouterKeyResponse;
  return json.data;
}

export function formatModelPrice(priceStr: string): string {
  const price = Number(priceStr);
  if (!price) return "Free";
  const perMillion = price * 1_000_000;
  if (perMillion < 0.01) return `$${(perMillion * 1000).toFixed(2)}/B`;
  return `$${perMillion.toFixed(2)}/M`;
}

export function formatTokenCount(tokens: number): string {
  if (tokens >= 1_000_000) return `${Number((tokens / 1_000_000).toFixed(1))}M`;
  if (tokens >= 1_000) return `${Math.round(tokens / 1_000)}K`;
  return String(tokens);
}
