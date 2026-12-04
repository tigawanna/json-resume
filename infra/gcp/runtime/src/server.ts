import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { decodeBudgetNotification } from "./budget/message.js";
import type { SpendGuardConfig } from "./config.js";
import { disableWorkloads } from "./google/api.js";
import type { GoogleApiClient } from "./google/client.js";
import { verifyPushToken, type PushTokenClient } from "./google/auth.js";

const MAX_BODY_BYTES = 65_536;

export function createPushHandler({
  config,
  googleApi,
  tokenClient,
}: {
  config: SpendGuardConfig;
  googleApi: GoogleApiClient;
  tokenClient: PushTokenClient;
}) {
  return async ({ request, response }: { request: IncomingMessage; response: ServerResponse }) => {
    if (request.method === "GET" && request.url === "/healthz") {
      writeResponse({ response, status: 200, body: { status: "ok" } });
      return;
    }
    if (request.method !== "POST" || request.url !== "/") {
      writeResponse({ response, status: request.url === "/" ? 405 : 404 });
      return;
    }

    try {
      await verifyPushToken({
        authorization: request.headers.authorization,
        client: tokenClient,
        audience: config.pushAudience,
        email: config.pushServiceAccount,
      });
    } catch {
      writeResponse({ response, status: 401 });
      return;
    }

    let decision: { shouldDisable: boolean };
    try {
      const body = await readBody({ request });
      decision = decodeBudgetNotification({ body, config });
    } catch (error: unknown) {
      // Push treats any non-2xx as a nack and redelivers for 7 days; a bad
      // body never gets better, so log it and acknowledge.
      logEvent({ event: "spend_guard_message_rejected", error });
      writeResponse({ response, status: 204 });
      return;
    }
    if (!decision.shouldDisable) {
      writeResponse({ response, status: 204 });
      return;
    }

    try {
      await disableWorkloads({ config, client: googleApi });
      writeResponse({ response, status: 204 });
    } catch (error: unknown) {
      logEvent({ event: "spend_guard_action_failed", error });
      writeResponse({ response, status: 503 });
    }
  };
}

export function createSpendGuardServer({
  config,
  googleApi,
  tokenClient,
}: {
  config: SpendGuardConfig;
  googleApi: GoogleApiClient;
  tokenClient: PushTokenClient;
}) {
  const handler = createPushHandler({ config, googleApi, tokenClient });
  return createServer((request, response) => {
    void handler({ request, response }).catch((error: unknown) => {
      logEvent({ event: "spend_guard_request_failed", error });
      if (!response.headersSent) writeResponse({ response, status: 500 });
      else if (!response.writableEnded) response.end();
    });
  });
}

function readBody({ request }: { request: IncomingMessage }) {
  return new Promise<string>((resolve, reject) => {
    let body = "";
    let size = 0;
    let tooLarge = false;
    request.setEncoding("utf8");
    request.on("data", (chunk: string) => {
      if (tooLarge) return;
      size += Buffer.byteLength(chunk);
      if (size > MAX_BODY_BYTES) {
        tooLarge = true;
        reject(new Error("Pub/Sub body exceeds limit"));
        return;
      }
      body += chunk;
    });
    request.on("end", () => resolve(body));
    request.on("error", () => reject(new Error("Failed to read Pub/Sub body")));
  });
}

function writeResponse({
  response,
  status,
  body,
}: {
  response: ServerResponse;
  status: number;
  body?: unknown;
}) {
  response.statusCode = status;
  if (body !== undefined) {
    response.setHeader("Content-Type", "application/json");
    response.end(JSON.stringify(body));
    return;
  }
  response.end();
}

function logEvent({ event, error }: { event: string; error: unknown }) {
  const message = error instanceof Error ? error.message : "Unknown error";
  process.stdout.write(`${JSON.stringify({ level: "error", event, message })}\n`);
}
