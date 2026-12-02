import { setTimeout as delay } from "node:timers/promises";
import type { SpendGuardConfig } from "../config.js";
import type { GoogleApiClient, GoogleRequest } from "./client.js";
import { disableApiGatewayConsumer } from "./service-usage.js";
import {
  readCloudRunOperation,
  readCloudRunService,
  readSchedulerJob,
  type CloudRunOperation,
} from "./types.js";

type Dependencies = {
  client: GoogleApiClient;
  sleep?: (milliseconds: number) => Promise<void>;
};

/** Scale Nest to zero, pause the weekly compactor, disable API Gateway. No resume. */
export async function disableWorkloads({
  config,
  client,
  sleep,
}: { config: SpendGuardConfig } & Dependencies) {
  await Promise.all([
    disableNestApi({ config, client, sleep }),
    pauseWeeklyCompactor({ config, client }),
    disableApiGatewayConsumer({ config, client }),
  ]);
}

async function disableNestApi({
  config,
  client,
  sleep = delay,
}: { config: SpendGuardConfig } & Dependencies) {
  const url = `https://run.googleapis.com/v2/${config.nestApiService}`;
  const current = await getCloudRunService({ client, url });
  if (current.scaling?.scalingMode === "MANUAL" && current.scaling.manualInstanceCount === 0)
    return;

  const response = await client.request({
    url,
    method: "PATCH",
    params: { updateMask: "scaling.manualInstanceCount" },
    data: { scaling: { manualInstanceCount: 0 } },
  });
  await waitForOperation({
    client,
    operation: readCloudRunOperation({ data: response.data }),
    sleep,
  });
  const updated = await getCloudRunService({ client, url });
  if (updated.scaling?.scalingMode !== "MANUAL" || updated.scaling.manualInstanceCount !== 0) {
    throw new Error("Cloud Run did not confirm scale-to-zero");
  }
}

async function getCloudRunService({ client, url }: { client: GoogleApiClient; url: string }) {
  const response = await client.request({ url, method: "GET" });
  return readCloudRunService({ data: response.data });
}

async function waitForOperation({
  client,
  operation,
  sleep,
}: {
  client: GoogleApiClient;
  operation: CloudRunOperation;
  sleep: (milliseconds: number) => Promise<void>;
}) {
  let current = operation;
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if (current.done) {
      if (current.error)
        throw new Error(current.error.message ?? "Cloud Run disable operation failed");
      return;
    }
    if (!current.name) throw new Error("Cloud Run returned an operation without a name");
    await sleep(1000);
    const response = await client.request({
      url: `https://run.googleapis.com/v2/${current.name}`,
      method: "GET",
    });
    current = readCloudRunOperation({ data: response.data });
  }
  throw new Error("Cloud Run disable operation timed out");
}

async function pauseWeeklyCompactor({
  config,
  client,
}: {
  config: SpendGuardConfig;
  client: GoogleApiClient;
}) {
  const url = `https://cloudscheduler.googleapis.com/v1/${config.weeklyCompactorJob}`;
  const current = await getSchedulerJob({ client, url });
  if (current.state === "PAUSED") return;

  try {
    await client.request({ url: `${url}:pause`, method: "POST", data: {} });
  } catch (error: unknown) {
    const updated = await getSchedulerJob({ client, url });
    if (updated.state === "PAUSED") return;
    throw error;
  }
  const updated = await getSchedulerJob({ client, url });
  if (updated.state !== "PAUSED") throw new Error("Cloud Scheduler did not confirm pause");
}

async function getSchedulerJob({ client, url }: { client: GoogleApiClient; url: string }) {
  const response = await client.request({ url, method: "GET" });
  return readSchedulerJob({ data: response.data });
}

export type { GoogleRequest };
