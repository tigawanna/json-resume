function allowedOrigin({ request }: { request: Request }) {
  const origin = request.headers.get("origin");
  if (!origin) return null;
  if (origin !== new URL(request.url).origin) return null;
  return origin;
}

export function isAllowedOrigin({ request }: { request: Request }) {
  return allowedOrigin({ request }) !== null;
}

function applyCors({ response, request }: { response: Response; request: Request }) {
  const headers = new Headers(response.headers);
  const origin = allowedOrigin({ request });
  if (origin) headers.set("Access-Control-Allow-Origin", origin);
  headers.set("Access-Control-Allow-Credentials", "true");
  headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  headers.set("Access-Control-Allow-Headers", "Content-Type");
  headers.set("Vary", "Origin");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export function withCors({ response, request }: { response: Response; request: Request }) {
  return applyCors({ response, request });
}

export function jsonError({
  request,
  message,
  status,
}: {
  request: Request;
  message: string;
  status: number;
}) {
  return applyCors({
    request,
    response: new Response(JSON.stringify({ error: message }), {
      status,
      headers: { "Content-Type": "application/json" },
    }),
  });
}

export function preflightResponse({ request }: { request: Request }) {
  return applyCors({ request, response: new Response(null, { status: 204 }) });
}
