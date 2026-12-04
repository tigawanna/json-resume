import * as GCP from "@alchemy.run/gcp";
import { adopt } from "alchemy/AdoptPolicy";
import * as Output from "alchemy/Output";
import * as Effect from "effect/Effect";
import { existingGatewayUrl } from "../gateway/gcloud.ts";
import {
  FIREBASE_PROJECT_ID,
  GATEWAY_ACCOUNT_ID,
  GATEWAY_BACKEND_AUDIENCE,
} from "../gateway/names.ts";
import { nestImage } from "../images/nest-image.ts";
import { grantPostgresAccessor, nestSecrets, postgresUrlEnv } from "./secrets.ts";

/**
 * "crafted", not "cravfted", is intentional: the Firebase Hosting custom
 * domain was registered with this spelling and it is the live web origin.
 */
const FRONTEND_URL = "https://crafted.tigawanna.vip";

/**
 * Product Nest HTTP. Cut 2: IAM on; only GatewayRuntime has `run.invoker`.
 * Ingress stays ALL — API Gateway cannot reach internal-only Run.
 * `maxInstanceCount` is the real spend cap; the spend guard reacts hours late.
 */
export default class NestApi extends GCP.Run.Service<NestApi>()(
  "NestApi",
  Effect.gen(function* () {
    const { imageRef } = yield* nestImage;

    const runtime = yield* GCP.IAM.ServiceAccount("NestRuntime", {
      displayName: "cravfted-nest Cloud Run",
    });

    const gatewayRuntime = yield* GCP.IAM.ServiceAccount("GatewayRuntime", {
      accountId: GATEWAY_ACCOUNT_ID,
      displayName: "cravfted API Gateway → Nest",
    }).pipe(adopt(true));

    const { postgresUrl } = yield* nestSecrets;

    yield* grantPostgresAccessor({
      id: "NestReadsPostgresUrl",
      postgresUrl,
      member: runtime.email,
    });

    // The Gateway is built from this service's URI, so it cannot be an input.
    // Read the live hostname instead; the first-ever deploy falls back to the
    // web origin and the next deploy picks the Gateway up.
    const serverUrl = (yield* Effect.promise(existingGatewayUrl)) ?? FRONTEND_URL;

    return {
      serviceId: "cravfted-nest",
      invokerIamDisabled: false,
      customAudiences: [GATEWAY_BACKEND_AUDIENCE],
      template: {
        serviceAccount: runtime.email,
        maxInstanceRequestConcurrency: 40,
        scaling: { minInstanceCount: 0, maxInstanceCount: 2 },
        containers: [
          {
            image: imageRef,
            ports: [{ containerPort: 8080 }],
            resources: { limits: { cpu: "1", memory: "512Mi" }, cpuIdle: true },
            env: [
              { name: "NODE_ENV", value: "production" },
              { name: "FIREBASE_PROJECT_ID", value: FIREBASE_PROJECT_ID },
              { name: "SYNC_PROJECTION_ENABLED", value: "false" },
              { name: "POSTGRES_POOL_MAX", value: "2" },
              { name: "GATEWAY_BACKEND_AUDIENCE", value: GATEWAY_BACKEND_AUDIENCE },
              {
                name: "GATEWAY_SERVICE_ACCOUNT_EMAIL",
                value: Output.interpolate`${gatewayRuntime.email}`,
              },
              { name: "SERVER_URL", value: serverUrl },
              { name: "FRONTEND_URL", value: FRONTEND_URL },
              postgresUrlEnv({ postgresUrl }),
            ],
            startupProbe: {
              httpGet: { path: "/health", port: 8080 },
              periodSeconds: 5,
              failureThreshold: 24,
            },
          },
        ],
      },
    };
  }),
  Effect.succeed({}),
) {}
