import type { SpendGuardConfig } from "../../runtime/src/config.js";
import type { PushTokenClient } from "../../runtime/src/google/auth.js";
import type { GoogleApiClient, GoogleRequest } from "../../runtime/src/google/client.js";
import { API_GATEWAY_CONSUMER_SERVICE } from "../../runtime/src/google/service-usage.js";
import { spendGuardConfig } from "../fixtures.js";

export function createFakeGoogleApi({
  config = spendGuardConfig,
}: { config?: SpendGuardConfig } = {}) {
  const requests: GoogleRequest[] = [];
  let serviceDisabled = false;
  let schedulerPaused = false;
  let apiGatewayDisabled = false;
  let failActions = false;
  const apiGatewayUrl = `https://serviceusage.googleapis.com/v1/projects/${config.project}/services/${API_GATEWAY_CONSUMER_SERVICE}`;
  const client: GoogleApiClient = {
    request: async (request) => {
      requests.push(request);
      if (failActions && (request.method === "PATCH" || request.method === "POST")) {
        throw new Error("Action failed");
      }
      if (request.url === `https://run.googleapis.com/v2/${config.nestApiService}`) {
        if (request.method === "PATCH") {
          serviceDisabled = true;
          return {
            data: {
              name: "projects/test-project/locations/us-central1/services/operations/disable",
              done: true,
            },
          };
        }
        return {
          data: {
            scaling: serviceDisabled
              ? { scalingMode: "MANUAL", manualInstanceCount: 0 }
              : { scalingMode: "AUTOMATIC", minInstanceCount: 0, maxInstanceCount: 2 },
          },
        };
      }
      if (request.url.includes("/services/operations/disable")) {
        return { data: { done: true } };
      }
      if (request.url === `https://cloudscheduler.googleapis.com/v1/${config.weeklyCompactorJob}`) {
        return { data: { state: schedulerPaused ? "PAUSED" : "ENABLED" } };
      }
      if (
        request.url ===
        `https://cloudscheduler.googleapis.com/v1/${config.weeklyCompactorJob}:pause`
      ) {
        schedulerPaused = true;
        return { data: { state: "PAUSED" } };
      }
      if (request.url === apiGatewayUrl) {
        return { data: { state: apiGatewayDisabled ? "DISABLED" : "ENABLED" } };
      }
      if (request.url === `${apiGatewayUrl}:disable`) {
        apiGatewayDisabled = true;
        return { data: { done: true } };
      }
      throw new Error(`Unexpected request ${request.method} ${request.url}`);
    },
  };
  return {
    client,
    requests,
    failActions: () => {
      failActions = true;
    },
    markDisabled: () => {
      serviceDisabled = true;
      schedulerPaused = true;
      apiGatewayDisabled = true;
    },
    isDisabled: () => serviceDisabled && schedulerPaused && apiGatewayDisabled,
  };
}

export function createFakeTokenClient({
  email = spendGuardConfig.pushServiceAccount,
}: { email?: string } = {}): PushTokenClient {
  return {
    getFederatedSignonCertsAsync: async () => ({ certs: { key: "certificate" } }),
    verifySignedJwtWithCertsAsync: async () => ({
      getPayload: () => ({ email, email_verified: true }),
    }),
  };
}
