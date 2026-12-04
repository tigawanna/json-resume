import { execFile } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";
import { GCP_PROJECT_ID } from "../spend-guard/names.ts";
import { GATEWAY_API_ID, GATEWAY_ID, GATEWAY_REGION } from "./names.ts";

const execFileAsync = promisify(execFile);

/** Async on purpose: a blocked event loop stops Alchemy renewing its state lock. */
export async function gcloud(args: string[]) {
  const { stdout } = await execFileAsync("gcloud", args, {
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });
  return stdout.trim();
}

export const gatewayLocation = [`--location=${GATEWAY_REGION}`, `--project=${GCP_PROJECT_ID}`];

/** Parent API. Alchemy has ApisConfig only — no Api or Gateway resource. */
export async function ensureApiGatewayApi() {
  await gcloud([
    "services",
    "enable",
    "apigateway.googleapis.com",
    "servicemanagement.googleapis.com",
    "servicecontrol.googleapis.com",
    `--project=${GCP_PROJECT_ID}`,
  ]);
  try {
    await gcloud([
      "api-gateway",
      "apis",
      "describe",
      GATEWAY_API_ID,
      `--project=${GCP_PROJECT_ID}`,
    ]);
  } catch {
    await gcloud([
      "api-gateway",
      "apis",
      "create",
      GATEWAY_API_ID,
      `--project=${GCP_PROJECT_ID}`,
      "--display-name=CraVfted API",
    ]);
  }
}

export async function describeGateway({ field }: { field: string }) {
  try {
    return await gcloud([
      "api-gateway",
      "gateways",
      "describe",
      GATEWAY_ID,
      ...gatewayLocation,
      `--format=value(${field})`,
    ]);
  } catch {
    return "";
  }
}

/** `https://<host>` of the live gateway, or undefined before the first deploy. */
export async function existingGatewayUrl() {
  const hostname = await describeGateway({ field: "defaultHostname" });
  return hostname.length > 0 ? `https://${hostname}` : undefined;
}

export async function waitUntilGatewayIdle() {
  for (let attempt = 0; attempt < 36; attempt += 1) {
    const state = await describeGateway({ field: "state" });
    if (state === "" || state === "ACTIVE" || state === "FAILED") return state;
    await sleep(10_000);
  }
  return describeGateway({ field: "state" });
}

export async function attachedConfigId() {
  const name = await describeGateway({ field: "apiConfig" });
  return name.split("/").at(-1) ?? "";
}
