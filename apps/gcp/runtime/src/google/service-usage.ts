import { setTimeout as delay } from "node:timers/promises";
import type { SpendGuardConfig } from "../config.js";
import type { GoogleApiClient } from "./client.js";
import { readCloudRunOperation, readConsumerService } from "./types.js";

/** Project consumer API that hosts `cravfted-gateway`. Guard cannot re-enable it. */
export const API_GATEWAY_CONSUMER_SERVICE = "apigateway.googleapis.com";

export async function disableApiGatewayConsumer({
  config,
  client,
}: {
  config: SpendGuardConfig;
  client: GoogleApiClient;
}) {
  const name = `projects/${config.project}/services/${API_GATEWAY_CONSUMER_SERVICE}`;
  const url = `https://serviceusage.googleapis.com/v1/${name}`;
  const current = await getConsumerService({ client, url });
  if (current.state === "DISABLED") return;

  const response = await client.request({
    url: `${url}:disable`,
    method: "POST",
    data: { disableDependentServices: false },
  });
  const operation = readCloudRunOperation({ data: response.data });
  if (operation.name && operation.done !== true) {
    await waitForServiceUsageOperation({ client, operationName: operation.name });
  }
  const updated = await getConsumerService({ client, url });
  if (updated.state !== "DISABLED") {
    throw new Error("Service Usage did not confirm API Gateway disabled");
  }
}

async function getConsumerService({ client, url }: { client: GoogleApiClient; url: string }) {
  const response = await client.request({ url, method: "GET" });
  return readConsumerService({ data: response.data });
}

async function waitForServiceUsageOperation({
  client,
  operationName,
}: {
  client: GoogleApiClient;
  operationName: string;
}) {
  const operationUrl = `https://serviceusage.googleapis.com/v1/${operationName}`;
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const response = await client.request({ url: operationUrl, method: "GET" });
    const current = readCloudRunOperation({ data: response.data });
    if (current.done) {
      if (current.error) {
        throw new Error(current.error.message ?? "API Gateway disable operation failed");
      }
      return;
    }
    await delay(1000);
  }
  throw new Error("API Gateway disable operation timed out");
}
