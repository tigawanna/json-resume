import * as GCP from "@alchemy.run/gcp";
import { adopt } from "alchemy/AdoptPolicy";
import * as Output from "alchemy/Output";
import * as Effect from "effect/Effect";

/**
 * One Secret Manager secret for every Nest process that needs Postgres:
 * HTTP Cloud Run **and** the compaction Job (cut 3). Same logical id
 * `PostgresUrl` / `cravfted-postgres-url`. Adopt once; do not declare a
 * second secret. Each runtime SA gets its own `IAM.Member` (accessor).
 *
 * `alchemy destroy` deletes this secret and versions.
 */
export const nestSecrets = Effect.gen(function* () {
  const postgresUrl = yield* GCP.SecretManager.Secret("PostgresUrl", {
    secretId: "cravfted-postgres-url",
  }).pipe(adopt(true));

  return { postgresUrl };
});

export function grantPostgresAccessor({
  id,
  postgresUrl,
  member,
}: {
  id: string;
  postgresUrl: { name: Output.Output<string> };
  member: Output.Output<string> | string;
}) {
  return GCP.IAM.Member(id, {
    kind: "secretmanager.secret",
    name: postgresUrl.name,
    role: "roles/secretmanager.secretAccessor",
    member: typeof member === "string" ? member : Output.interpolate`serviceAccount:${member}`,
  });
}

export function postgresUrlEnv({
  postgresUrl,
}: {
  postgresUrl: { secretId: Output.Output<string> | string };
}) {
  return {
    name: "POSTGRES_URL",
    valueSource: {
      secretKeyRef: { secret: postgresUrl.secretId, version: "latest" },
    },
  };
}
