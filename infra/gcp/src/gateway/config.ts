import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { GCP_PROJECT_ID } from "../spend-guard/names.ts";
import { gcloud } from "./gcloud.ts";
import { GATEWAY_API_ID } from "./names.ts";

async function apiConfigExists({ apiConfigId }: { apiConfigId: string }) {
  try {
    await gcloud([
      "api-gateway",
      "api-configs",
      "describe",
      apiConfigId,
      `--api=${GATEWAY_API_ID}`,
      `--project=${GCP_PROJECT_ID}`,
    ]);
    return true;
  } catch {
    return false;
  }
}

/**
 * Create the hashed config before Alchemy adopts it as `FirebaseApiConfig`.
 * The Gateway must be switched here first: Alchemy then replaces the old
 * config id and deletes it, which fails while the Gateway still serves it.
 */
export async function ensureApiConfig({
  apiConfigId,
  contents,
  serviceAccountEmail,
}: {
  apiConfigId: string;
  contents: string;
  serviceAccountEmail: string;
}) {
  if (await apiConfigExists({ apiConfigId })) return;
  const dir = await mkdtemp(join(tmpdir(), "cravfted-gw-"));
  try {
    const specPath = join(dir, "gateway.openapi.yaml");
    await writeFile(specPath, contents);
    try {
      await gcloud([
        "api-gateway",
        "api-configs",
        "create",
        apiConfigId,
        `--api=${GATEWAY_API_ID}`,
        `--project=${GCP_PROJECT_ID}`,
        `--openapi-spec=${specPath}`,
        `--backend-auth-service-account=${serviceAccountEmail}`,
        "--display-name=CraVfted API v1",
      ]);
    } catch (error: unknown) {
      const text = error instanceof Error ? error.message : String(error);
      if (!text.toLowerCase().includes("already exists") && !text.includes("ALREADY_EXISTS")) {
        throw error;
      }
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
