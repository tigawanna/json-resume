import { Annotations } from "aws-cdk-lib";
import { HttpMethod, type HttpApi, type HttpRouteIntegration } from "aws-cdk-lib/aws-apigatewayv2";
import { HttpJwtAuthorizer } from "aws-cdk-lib/aws-apigatewayv2-authorizers";
import type { Construct } from "constructs";
import { isEmulator } from "./emulator.js";

/**
 * Firebase JWT check on `/api/sync/*` only. Other Nest routes keep verifying
 * the ID token inside the app. OPTIONS stays on the default route so CORS
 * preflight (no token) still works.
 *
 * Issuer is `https://securetoken.google.com/{FIREBASE_PROJECT_ID}` unless
 * `SYNC_JWT_ISSUER` is set. Floci skips the authorizer unless that URL is
 * reachable.
 */
export function addSyncJwtRoutes({
  scope,
  httpApi,
  integration,
}: {
  scope: Construct;
  httpApi: HttpApi;
  integration: HttpRouteIntegration;
}) {
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const issuer =
    process.env.SYNC_JWT_ISSUER ??
    (projectId && !isEmulator ? `https://securetoken.google.com/${projectId}` : undefined);
  if (!issuer) {
    Annotations.of(scope).addWarningV2(
      "resume:sync-jwt-off",
      "SYNC_JWT_ISSUER / FIREBASE_PROJECT_ID unset: /api/sync/* is not JWT-checked at the gateway.",
    );
    return;
  }

  const authorizer = new HttpJwtAuthorizer("SyncJwt", issuer, {
    jwtAudience: [process.env.SYNC_JWT_AUDIENCE ?? projectId ?? issuer],
  });

  httpApi.addRoutes({
    path: "/api/sync/{proxy+}",
    methods: [HttpMethod.GET, HttpMethod.POST],
    integration,
    authorizer,
  });
}
