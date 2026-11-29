import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { syncProjectionCharge } from "@repo/db/postgres/schema/sync-schema";
import type { AppEnv } from "../config/env.schema.js";
import { eq, sql } from "drizzle-orm";
import { DRIZZLE, type DrizzleDB } from "../database/database.module.js";
import { ResumeCreditChargeService } from "../credits/resume-credit-charge.service.js";

const POLL_INTERVAL_MS = 1_000;
const CLAIM_LIMIT = 100;

type ChargeRow = {
  id: string;
  user_id: string;
  resume_id: string;
  created_at: Date | string;
  attempts: number;
};

/** Processes the durable charge outbox written atomically by the SQL harvester. */
@Injectable()
export class ProjectionChargeService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(ProjectionChargeService.name);
  private timer: NodeJS.Timeout | undefined;
  private current: Promise<void> | undefined;
  private stopped = false;

  constructor(
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
    private readonly charges: ResumeCreditChargeService,
    private readonly config: ConfigService<AppEnv, true>,
  ) {}

  onApplicationBootstrap() {
    if (this.config.get("SYNC_PROJECTION_ENABLED", { infer: true }) === "true")
      this.schedule({ delay: 0 });
  }

  async onModuleDestroy() {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    await this.current;
  }

  async drain({ limit = CLAIM_LIMIT }: { limit?: number } = {}) {
    const result = await this.db.execute<ChargeRow>(
      sql`select * from claim_projection_charges(${limit}::int)`,
    );
    for (const row of result.rows) await this.process({ row });
    return result.rows.length;
  }

  private async process({ row }: { row: ChargeRow }) {
    try {
      await this.charges.chargeProjectedResume({
        userId: row.user_id,
        resumeId: row.resume_id,
        createdAt: new Date(row.created_at),
      });
      await this.db
        .update(syncProjectionCharge)
        .set({ completedAt: new Date(), lockedUntil: null, lastError: null, updatedAt: new Date() })
        .where(eq(syncProjectionCharge.id, row.id));
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      const backoffMs = Math.min(60_000, 1_000 * 2 ** Math.max(0, row.attempts - 1));
      await this.db
        .update(syncProjectionCharge)
        .set({
          lockedUntil: null,
          availableAt: new Date(Date.now() + backoffMs),
          lastError: message.slice(0, 500),
          updatedAt: new Date(),
        })
        .where(eq(syncProjectionCharge.id, row.id));
      this.logger.warn(
        `credits.projection_retry ${JSON.stringify({ resumeId: row.resume_id, attempts: row.attempts })}`,
      );
    }
  }

  private schedule({ delay }: { delay: number }) {
    if (this.stopped) return;
    this.timer = setTimeout(() => void this.run(), delay);
    this.timer.unref();
  }

  private run() {
    if (this.current) return this.current;
    this.current = this.execute();
    return this.current;
  }

  private async execute() {
    try {
      await this.drain();
    } catch (error: unknown) {
      this.logger.error(
        "credits.projection_worker_failed",
        error instanceof Error ? error.stack : String(error),
      );
    } finally {
      this.current = undefined;
      this.schedule({ delay: POLL_INTERVAL_MS });
    }
  }
}
