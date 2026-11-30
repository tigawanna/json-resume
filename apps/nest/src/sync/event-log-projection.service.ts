import { Injectable, Logger } from "@nestjs/common";
import { EventLogHarvester, type DrizzleExecutor } from "./event-log-harvester.js";

const BATCH_SIZE = 500;
const MAX_ROUNDS = 50;

export type CatchUpResult = {
  processed: number;
  pending: number;
  drained: boolean;
};

export class ProjectionBacklogError extends Error {
  constructor({ pending }: { pending: number }) {
    super(`Projection backlog remains (${pending} events); refusing destructive maintenance`);
    this.name = "ProjectionBacklogError";
  }
}

/**
 * Drives the Postgres harvester until the pending queue is empty. Ordering,
 * retries, the permanent-failure outbox and row expansion all live in the
 * database; Nest keeps only the orchestration loop.
 */
@Injectable()
export class EventLogProjectionService {
  private readonly logger = new Logger(EventLogProjectionService.name);

  constructor(private readonly harvester: EventLogHarvester) {}

  async catchUp({
    db,
    requireDrained = false,
  }: {
    db?: DrizzleExecutor;
    requireDrained?: boolean;
  } = {}): Promise<CatchUpResult> {
    let processed = 0;
    let pending = 0;
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const result = await this.harvester.run({ limit: BATCH_SIZE, db });
      processed += result.processed;
      pending = result.pending;
      if (result.drained) return { processed, pending, drained: true };
    }
    if (requireDrained) throw new ProjectionBacklogError({ pending });
    this.logger.warn(`sync.projection_backlog ${JSON.stringify({ processed, pending })}`);
    return { processed, pending, drained: false };
  }

  /** Clear failure markers so the next catchUp re-harvests the rows. */
  async requeueFailed({ userId }: { userId?: string } = {}): Promise<number> {
    const requeued = await this.harvester.requeueFailed({ userId });
    if (requeued > 0)
      this.logger.warn(
        `sync.projection_requeued ${JSON.stringify({ requeued, userId: userId ?? null })}`,
      );
    return requeued;
  }
}
