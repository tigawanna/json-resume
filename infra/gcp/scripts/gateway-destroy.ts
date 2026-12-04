import { gatewayLocation, gcloud } from "../src/gateway/gcloud.ts";
import { GATEWAY_API_ID, GATEWAY_ID } from "../src/gateway/names.ts";
import { GCP_PROJECT_ID } from "../src/spend-guard/names.ts";

/**
 * `alchemy destroy` cannot remove what gcloud created. Order matters:
 * Gateway first (it pins a config), then every config, then the parent Api.
 */
async function ignoreMissing({ run }: { run: () => Promise<unknown> }) {
  try {
    await run();
  } catch (error: unknown) {
    const text = error instanceof Error ? error.message : String(error);
    if (!text.includes("NOT_FOUND") && !text.toLowerCase().includes("not found")) throw error;
  }
}

const project = `--project=${GCP_PROJECT_ID}`;

await ignoreMissing({
  run: () =>
    gcloud(["api-gateway", "gateways", "delete", GATEWAY_ID, ...gatewayLocation, "--quiet"]),
});

const configs = await gcloud([
  "api-gateway",
  "api-configs",
  "list",
  `--api=${GATEWAY_API_ID}`,
  project,
  "--format=value(name.basename())",
]).catch(() => "");

for (const configId of configs.split("\n").filter(Boolean)) {
  await ignoreMissing({
    run: () =>
      gcloud([
        "api-gateway",
        "api-configs",
        "delete",
        configId,
        `--api=${GATEWAY_API_ID}`,
        project,
        "--quiet",
      ]),
  });
}

await ignoreMissing({
  run: () => gcloud(["api-gateway", "apis", "delete", GATEWAY_API_ID, project, "--quiet"]),
});

process.stdout.write("API Gateway, configs, and Api removed.\n");
