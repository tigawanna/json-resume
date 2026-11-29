import { ConfigService } from "@nestjs/config";
import { Test } from "@nestjs/testing";
import { DRIZZLE } from "../database/database.module.js";
import { ReadinessService } from "./readiness.service.js";

async function createService({
  ready = true,
  error,
  projectionEnabled = true,
}: {
  ready?: boolean;
  error?: unknown;
  projectionEnabled?: boolean;
} = {}) {
  const execute = vi.fn();
  if (error) execute.mockRejectedValue(error);
  else {
    execute.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [{ ready }] });
  }
  const transaction = vi.fn(
    async (callback: (tx: { execute: typeof execute }) => Promise<unknown>) =>
      callback({ execute }),
  );
  const moduleRef = await Test.createTestingModule({
    providers: [
      ReadinessService,
      { provide: DRIZZLE, useValue: { transaction } },
      {
        provide: ConfigService,
        useValue: { get: () => (projectionEnabled ? "true" : "false") },
      },
    ],
  }).compile();
  return { service: moduleRef.get(ReadinessService), execute };
}

describe("ReadinessService", () => {
  it("sets a short query timeout and verifies projection metadata", async () => {
    const { service, execute } = await createService();
    await expect(service.check()).resolves.toBeUndefined();
    expect(execute).toHaveBeenCalledTimes(2);
  });

  it("fails readiness when projection functions or columns are missing", async () => {
    const { service } = await createService({ ready: false });
    await expect(service.check()).rejects.toThrow(/database unavailable/);
  });

  it("checks only event-log tables in event-log-only mode", async () => {
    const { service, execute } = await createService({ projectionEnabled: false });
    await expect(service.check()).resolves.toBeUndefined();
    expect(execute).toHaveBeenCalledTimes(2);
  });

  it("fails readiness when the timed query fails", async () => {
    const { service } = await createService({
      error: new Error("statement timeout"),
    });
    await expect(service.check()).rejects.toThrow(/database unavailable/);
  });

  it("fails immediately once shutdown is marked", async () => {
    const { service, execute } = await createService();
    service.markShuttingDown();
    await expect(service.check()).rejects.toThrow(/shutting down/);
    expect(execute).not.toHaveBeenCalled();
  });
});
