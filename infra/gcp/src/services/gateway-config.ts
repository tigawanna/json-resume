import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gcloud } from "./gateway-gcloud.ts";
import { GATEWAY_API_ID } from "./gateway-names.ts";
import { GCP_PROJECT_ID } from "./spend-guard-names.ts";

function apiConfigExists({ apiConfigId }: { apiConfigId: string }) {
  try {
    gcloud([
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
 * Create the hashed config before Alchemy replace/GC. Gateway must already
 * point here so the previous id (`cravfted-v1`) is no longer in use.
 */
export function ensureApiConfig({
  apiConfigId,
  contents,
  serviceAccountEmail,
}: {
  apiConfigId: string;
  contents: string;
  serviceAccountEmail: string;
}) {
  if (apiConfigExists({ apiConfigId })) return;
  const dir = mkdtempSync(join(tmpdir(), "cravfted-gw-"));
  try {
    const specPath = join(dir, "gateway.openapi.yaml");
    writeFileSync(specPath, contents);
    try {
      gcloud([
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
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      if (!text.includes("ALREADY_EXISTS") && !text.toLowerCase().includes("already exists")) {
        throw error;
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
