import * as GCP from "@alchemy.run/gcp";
import * as Effect from "effect/Effect";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import { HttpServerRequest } from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import { gatewayHealthPath, hopContentType, nestUpstreamPath } from "./gateway-paths.ts";
import NestApi from "./nest-api.ts";

function header(headers: Record<string, string | undefined>, name: string) {
  const value = headers[name] ?? headers[name.toLowerCase()];
  return value ?? "";
}

/**
 * Learning Function — **not in alchemy.run.ts**. Cut 2 is Google API
 * Gateway + Firebase JWT, not this file. Kept so baby-steps still compile.
 *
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
    // BareApi is an Effect (Alchemy classes are). InvokeService runs it
    // here at boot. Keep gcloud/Docker out of bare-api.ts — they live in
    // bare-api-image.ts, imported only from the stack.
    const backend = yield* GCP.Run.InvokeService(NestApi);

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

        // Function liveness. Nest /health and /ready are forwarded (product).
        if (url.pathname === gatewayHealthPath) {
          return yield* HttpServerResponse.json({
            ok: true,
            service: "gateway",
          });
        }

        const path = nestUpstreamPath({
          pathname: url.pathname,
          search: url.search,
        });
        if (path === undefined) {
          return HttpServerResponse.text(
            "Nest is at /api (web: VITE_NEST_API_URL + /api/...). /health and /ready are root.",
            { status: 404 },
          );
        }

        const accept = header(request.headers, "accept");
        const wantsSse = accept.includes("text/event-stream");

        if (wantsSse) {
          // 2. HOP ──> signed GET to Nest (same path the web uses). Token from InvokeService.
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

        // 2. HOP ──> signed request to Nest. Copy Nest's Content-Type (books
        // is JSON). HttpServerResponse.text without contentType is text/plain.
        const body = yield* request.text;
        const requestType = header(request.headers, "content-type");
        const response = yield* backend.fetch(path, {
          method: request.method,
          body: body.length > 0 ? body : undefined,
          headers: requestType.length > 0 ? { "content-type": requestType } : undefined,
        });
        // 3. OUT ──> full Nest body, same status + content-type.
        const text = yield* response.text;
        return HttpServerResponse.text(text, {
          status: response.status,
          contentType: hopContentType({ headers: response.headers }),
        });
      }).pipe(Effect.orDie),
    };
  }).pipe(
    // Effect DI (a Layer): *how* InvokeService runs — metadata tokens +
    // HttpClient. Does not grant IAM. Without it, yield* InvokeService
    // has no implementation.
    Effect.provide(GCP.Run.InvokeServiceHttp),
  ),
) {}
