import * as GCP from "@alchemy.run/gcp";
import * as Effect from "effect/Effect";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import { HttpServerRequest } from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import { bareApi } from "./bare-api.ts";

function header(headers: Record<string, string | undefined>, name: string) {
  const value = headers[name] ?? headers[name.toLowerCase()];
  return value ?? "";
}

/**
 * Public HTTP front door. Alchemy does not yet model Google API Gateway
 * (Api + Gateway in europe-west1) the way Pulumi does. This is the same
 * *shape*: public caller → identity → private Cloud Run.
 *
 * InvokeService grants this Function's Service Account roles/run.invoker on BareApi
 * and signs each hop with a Google ID token. Curl this URL, not nest.uri.
 *
 * SSE: backend.fetch() buffers the whole body (response.text). That would
 * hold the stream until Nest closes it. Effect models SSE as a Stream of
 * bytes: httpClient + HttpClientResponse.stream + HttpServerResponse.stream
 * so events flush as they arrive. Google API Gateway needs --enable-streaming
 * for the same reason; this Function is already a long-lived HTTP process.
 */
export default class Gateway extends GCP.Function<Gateway>()(
  "Gateway",
  { main: import.meta.url, invokerIamDisabled: true },
  Effect.gen(function* () {
    const api = yield* bareApi;
    // IAM lives here, not on .provide() below.
    // Deploy time: grant THIS Function's runtime Service Account roles/run.invoker on
    // BareApi (and bind nest.uri into the gateway env).
    // Request time: mint a Google ID token (audience = nest.uri) and send
    // Authorization: Bearer. Nest has invoker IAM on, so curl nestUrl → 403.
    const backend = yield* GCP.Run.InvokeService(api.nest);

    return {
      fetch: Effect.gen(function* () {
        // 1. IN ──> browser/curl hit *this* Cloud Run (gateway). Not Nest.
        const request = yield* HttpServerRequest;

        /**
         * JWT (not wired). Product: browser sends a Firebase ID token; Google
         * API Gateway verifies it, then calls Nest with a *Google* ID token.
         * If this Function were the front door, check Bearer here *before* HOP.
         *
         * `iss` = `https://securetoken.google.com/<project>`, `aud` = Firebase
         * project id, JWKS from Google. 401 on bad/expired signature.
         * Do not forward this token to Nest — InvokeService already sends the
         * Gateway SA's Google identity token. Nest trusts that SA
         * (`GATEWAY_SERVICE_ACCOUNT_EMAIL`), not the Firebase JWT.
         *
         * @example Bearer gate + verify
         * ```ts
         * const authorization = header(request.headers, "authorization");
         * const [scheme, token] = authorization.split(" ");
         * if (scheme !== "Bearer" || token === undefined || token.length === 0) {
         *   return HttpServerResponse.text("missing bearer token", { status: 401 });
         * }
         * const decoded = await getAuth().verifyIdToken(token, true);
         * // or: await jwtVerify(token, createRemoteJWKSet(jwksUrl), { issuer, audience })
         * ```
         */

        const url = new URL(request.originalUrl, "http://localhost");
        const path = `${url.pathname}${url.search}`;
        const accept = header(request.headers, "accept");
        const wantsSse = accept.includes("text/event-stream");

        if (wantsSse) {
          // 2. HOP ──> signed GET to Nest (same path). ID token added by InvokeService.
          const clientResponse = yield* backend.httpClient.get(path);
          // 3. OUT ──> do not buffer. Pipe Nest's byte stream to the caller as SSE.
          return HttpServerResponse.stream(
            HttpClientResponse.stream(Effect.succeed(clientResponse)),
            {
              status: clientResponse.status,
              headers: {
                "content-type": "text/event-stream",
                "cache-control": "no-cache",
                "x-accel-buffering": "no",
              },
            },
          );
        }

        // 2. HOP ──> signed request to Nest (path + method + body). Books, hello, etc.
        const body = yield* request.text;
        const response = yield* backend.fetch(path, {
          method: request.method,
          body: body.length > 0 ? body : undefined,
        });
        // 3. OUT ──> wait for the full Nest body, then send it back on the gateway response.
        const text = yield* response.text;
        return HttpServerResponse.text(text, { status: response.status });
      }).pipe(Effect.orDie),
    };
  }).pipe(
    // Effect DI (a Layer): *how* InvokeService runs — metadata tokens +
    // HttpClient. Does not grant IAM. Without it, yield* InvokeService
    // has no implementation.
    Effect.provide(GCP.Run.InvokeServiceHttp),
  ),
) {}
