import * as GCP from "@alchemy.run/gcp";
import * as Effect from "effect/Effect";

/**
 * Secret Manager *containers* for Nest. Alchemy creates the secret id,
 * not the connection string — that never belongs in git or in this file.
 *
 * Add a dummy version yourself, then GET / on the gateway should echo it:
 *
 *   printf 'postgres://dummy:dummy@localhost:5432/dummy' | \
 *     gcloud secrets versions add bare-api-secrets --data-file=-
 *
 * Cloud Run mounts `databaseUrl` as env DATABASE_URL (secretKeyRef),
 * same idea as Pulumi POSTGRES_URL in apps/gcp.
 */
export const bareApiSecrets = Effect.gen(function* () {
  const databaseUrl = yield* GCP.SecretManager.Secret("DatabaseUrl", {
    secretId: "bare-api-secrets",
  });

  return { databaseUrl };
});
