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
  // Declare the Secret Manager resource Alchemy tracks as "PostgresUrl".
  // secretId is the GCP name; adopt(true) binds an existing secret instead
  // of creating a second one.
  const postgresUrl = yield* GCP.SecretManager.Secret("PostgresUrl", {
    secretId: "cravfted-postgres-url",
  }).pipe(adopt(true));

  // Callers share this one handle (HTTP service + compaction job).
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
  // IAM binding on this secret: this SA may read versions.
  return GCP.IAM.Member(id, {
    kind: "secretmanager.secret",
    name: postgresUrl.name,
    role: "roles/secretmanager.secretAccessor",
    // Cloud Run wants `serviceAccount:email`; a full member string is used as-is.
    member: typeof member === "string" ? member : Output.interpolate`serviceAccount:${member}`,
  });
}

export function postgresUrlEnv({
  postgresUrl,
}: {
  postgresUrl: { secretId: Output.Output<string> | string };
}) {
  // Cloud Run env entry: inject POSTGRES_URL from the latest secret version
  // (not a plaintext value in the service spec).
  return {
    name: "POSTGRES_URL",
    valueSource: {
      secretKeyRef: { secret: postgresUrl.secretId, version: "latest" },
    },
  };
}
