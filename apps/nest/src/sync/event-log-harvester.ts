import { Inject, Injectable } from "@nestjs/common";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { DRIZZLE, type DrizzleDB } from "../database/database.module.js";

const harvestResultSchema = z.object({
  processed: z.number().int().nonnegative(),
  pending: z.number().int().nonnegative(),
  drained: z.boolean(),
});

export type HarvestResult = z.infer<typeof harvestResultSchema>;
export type DrizzleExecutor = Pick<DrizzleDB, "execute">;

/** Thin client for the Postgres harvester/materializer installed by migration 0003. */
@Injectable()
export class EventLogHarvester {
  constructor(@Inject(DRIZZLE) private readonly db: DrizzleDB) {}

  async run({
    limit,
    db = this.db,
  }: {
    limit: number;
    db?: DrizzleExecutor;
  }): Promise<HarvestResult> {
    const result = await db.execute<{ harvest_pending: unknown }>(
      sql`select harvest_pending(${limit}::int) as harvest_pending`,
    );
    return harvestResultSchema.parse(result.rows[0]?.harvest_pending);
  }

  async requeueFailed({ userId }: { userId?: string }): Promise<number> {
    const result = await this.db.execute<{ requeue_failed_events: string | number }>(
      sql`select requeue_failed_events(${userId ?? null}::text) as requeue_failed_events`,
    );
    return Number(result.rows[0]?.requeue_failed_events ?? 0);
  }
}
