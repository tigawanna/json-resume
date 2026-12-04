import { execFileSync } from "node:child_process";
import { GATEWAY_API_ID, GATEWAY_ID, GATEWAY_REGION } from "./gateway-names.ts";
import { GCP_PROJECT_ID } from "./spend-guard-names.ts";

export function gcloud(args: string[]) {
  return execFileSync("gcloud", args, { encoding: "utf8" }).trim();
}

/** Parent API. Alchemy has ApisConfig only — no Api resource. */
export function ensureApiGatewayApi() {
  gcloud([
    "services",
    "enable",
    "apigateway.googleapis.com",
    "servicemanagement.googleapis.com",
    "servicecontrol.googleapis.com",
    `--project=${GCP_PROJECT_ID}`,
  ]);
  try {
    gcloud(["api-gateway", "apis", "describe", GATEWAY_API_ID, `--project=${GCP_PROJECT_ID}`]);
  } catch {
    gcloud([
      "api-gateway",
      "apis",
      "create",
      GATEWAY_API_ID,
      `--project=${GCP_PROJECT_ID}`,
      "--display-name=CraVfted API",
    ]);
  }
}

function gatewayState(location: string[]) {
  try {
    return gcloud([
      "api-gateway",
      "gateways",
      "describe",
      GATEWAY_ID,
      ...location,
      "--format=value(state)",
    ]);
  } catch {
    return "";
  }
}

function waitUntilGatewayIdle({ location }: { location: string[] }) {
  for (let attempt = 0; attempt < 36; attempt += 1) {
    const state = gatewayState(location);
    if (state === "ACTIVE" || state === "FAILED") return state;
    if (state === "") return "";
    execFileSync("sleep", ["10"]);
  }
  return gatewayState(location);
}

function attachedConfigId({ location }: { location: string[] }) {
  try {
    const name = gcloud([
      "api-gateway",
      "gateways",
      "describe",
      GATEWAY_ID,
      ...location,
      "--format=value(apiConfig)",
    ]);
    const parts = name.split("/");
    return parts[parts.length - 1] ?? "";
  } catch {
    return "";
  }
}

/**
 * Gateway + SSE (`--enable-streaming` is create-only). Do not create when
 * describe already sees the name (CREATING). Update only when ACTIVE and
 * the attached config id differs.
 */
export function ensureStreamingGateway({ apiConfigId }: { apiConfigId: string }) {
  const location = [`--location=${GATEWAY_REGION}`, `--project=${GCP_PROJECT_ID}`];
  let state = waitUntilGatewayIdle({ location });
  if (state === "") {
    gcloud([
      "api-gateway",
      "gateways",
      "create",
      GATEWAY_ID,
      `--api=${GATEWAY_API_ID}`,
      `--api-config=${apiConfigId}`,
      "--display-name=CraVfted Gateway",
      "--enable-streaming",
      ...location,
    ]);
    state = waitUntilGatewayIdle({ location });
  } else if (state === "ACTIVE" && attachedConfigId({ location }) !== apiConfigId) {
    try {
      gcloud([
        "api-gateway",
        "gateways",
        "update",
        GATEWAY_ID,
        `--api-config=${apiConfigId}`,
        `--api=${GATEWAY_API_ID}`,
        ...location,
      ]);
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      if (!text.includes("ABORTED") && !text.includes("being created")) throw error;
      waitUntilGatewayIdle({ location });
    }
  }
  const hostname = gcloud([
    "api-gateway",
    "gateways",
    "describe",
    GATEWAY_ID,
    ...location,
    "--format=value(defaultHostname)",
  ]);
  return `https://${hostname}`;
}
