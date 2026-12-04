import type { PushTokenClient } from "@repo/gcp-runtime/google/auth.js";
import type { GoogleApiClient } from "@repo/gcp-runtime/google/client.js";
import { createSpendGuardServer } from "@repo/gcp-runtime/server.js";
import type { Server } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { budgetEnvelope, spendGuardConfig } from "../fixtures.js";
import { createFakeGoogleApi, createFakeTokenClient } from "./fakes.js";

const servers: Server[] = [];

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve, reject) => {
          server.close((error) => (error ? reject(error) : resolve()));
        }),
    ),
  );
});

describe("spend guard HTTP handler", () => {
  it("serves unauthenticated health checks", async () => {
    const baseUrl = await startServer({});
    const response = await fetch(`${baseUrl}/healthz`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
  });

  it("rejects unauthenticated pushes before reading targets", async () => {
    const fake = createFakeGoogleApi();
    const baseUrl = await startServer({ googleApi: fake.client });
    const response = await fetch(`${baseUrl}/`, { method: "POST", body: budgetEnvelope() });
    expect(response.status).toBe(401);
    expect(fake.requests).toHaveLength(0);
  });

  it("shuts down on a high notification and never re-enables on a lower duplicate", async () => {
    const fake = createFakeGoogleApi();
    const baseUrl = await startServer({ googleApi: fake.client });
    expect((await postBudget({ baseUrl, body: budgetEnvelope({ threshold: 1 }) })).status).toBe(
      204,
    );
    expect(fake.isDisabled()).toBe(true);
    expect((await postBudget({ baseUrl, body: budgetEnvelope({ threshold: 0.2 }) })).status).toBe(
      204,
    );
    expect(fake.isDisabled()).toBe(true);
  });

  it("returns a retryable failure when shutdown is only partially successful", async () => {
    const fake = createFakeGoogleApi();
    fake.failActions();
    const baseUrl = await startServer({ googleApi: fake.client });
    expect((await postBudget({ baseUrl, body: budgetEnvelope() })).status).toBe(503);
  });

  it("acknowledges authenticated malformed messages without acting", async () => {
    const fake = createFakeGoogleApi();
    const baseUrl = await startServer({ googleApi: fake.client });
    expect((await postBudget({ baseUrl, body: "not-json" })).status).toBe(204);
    expect(fake.requests).toHaveLength(0);
  });
});

async function startServer({
  googleApi = createFakeGoogleApi().client,
  tokenClient = createFakeTokenClient(),
}: {
  googleApi?: GoogleApiClient;
  tokenClient?: PushTokenClient;
} = {}) {
  const server = createSpendGuardServer({ config: spendGuardConfig, googleApi, tokenClient });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing test server address");
  return `http://127.0.0.1:${address.port}`;
}

async function postBudget({ baseUrl, body }: { baseUrl: string; body: string }) {
  return fetch(`${baseUrl}/`, {
    method: "POST",
    headers: { Authorization: "Bearer token", "Content-Type": "application/json" },
    body,
  });
}
