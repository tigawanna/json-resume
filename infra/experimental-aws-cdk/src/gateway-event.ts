import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from "aws-lambda";

export function nestInjectFromGatewayEvent({ event }: { event: APIGatewayProxyEventV2 }) {
  const query = event.rawQueryString ? `?${event.rawQueryString}` : "";
  const headers: Record<string, string> = {};
  for (const [name, value] of Object.entries(event.headers ?? {})) {
    if (value) headers[name] = value;
  }
  if (event.cookies?.length) headers.cookie = event.cookies.join("; ");

  let payload: string | Buffer | undefined;
  if (event.body) {
    payload = event.isBase64Encoded ? Buffer.from(event.body, "base64") : event.body;
  }

  return {
    method: event.requestContext.http.method,
    url: `${event.rawPath}${query}`,
    headers,
    payload,
    remoteAddress: event.requestContext.http.sourceIp,
  };
}

export function gatewayResultFromNestInject({
  response,
}: {
  response: { statusCode: number; headers: Record<string, unknown>; body: string };
}): APIGatewayProxyStructuredResultV2 {
  const headers: Record<string, string> = {};
  for (const [name, value] of Object.entries(response.headers)) {
    if (typeof value === "string") headers[name] = value;
    else if (Array.isArray(value)) headers[name] = value.join(", ");
    else if (typeof value === "number") headers[name] = String(value);
  }
  return {
    statusCode: response.statusCode,
    headers,
    body: response.body,
  };
}
