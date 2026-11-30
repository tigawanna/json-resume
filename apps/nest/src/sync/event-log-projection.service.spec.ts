import { describe, expect, it, vi } from "vitest";
import { EventLogHarvester } from "./event-log-harvester.js";
import {
  EventLogProjectionService,
  ProjectionBacklogError,
} from "./event-log-projection.service.js";

describe("EventLogProjectionService", () => {
  it("drives the harvester in batches until empty", async () => {
    const harvester = {
      run: vi
        .fn()
        .mockResolvedValueOnce({ processed: 500, pending: 1, drained: false })
        .mockResolvedValueOnce({ processed: 1, pending: 0, drained: true }),
    };
    const service = new EventLogProjectionService(harvester as unknown as EventLogHarvester);

    expect(await service.catchUp()).toEqual({ processed: 501, pending: 0, drained: true });
    expect(harvester.run).toHaveBeenCalledTimes(2);
    expect(harvester.run).toHaveBeenNthCalledWith(1, { limit: 500, db: undefined });
  });

  it("retries rows that failed their first attempt instead of stopping at zero processed", async () => {
    const harvester = {
      run: vi
        .fn()
        .mockResolvedValueOnce({ processed: 0, pending: 1, drained: false })
        .mockResolvedValueOnce({ processed: 1, pending: 0, drained: true }),
    };
    const service = new EventLogProjectionService(harvester as unknown as EventLogHarvester);

    expect(await service.catchUp()).toEqual({ processed: 1, pending: 0, drained: true });
    expect(harvester.run).toHaveBeenCalledTimes(2);
  });

  it("refuses destructive maintenance when the safety cap leaves a backlog", async () => {
    const harvester = {
      run: vi.fn().mockResolvedValue({ processed: 500, pending: 10, drained: false }),
    };
    const service = new EventLogProjectionService(harvester as unknown as EventLogHarvester);

    await expect(service.catchUp({ requireDrained: true })).rejects.toBeInstanceOf(
      ProjectionBacklogError,
    );
    expect(harvester.run).toHaveBeenCalledTimes(50);
  });
});
