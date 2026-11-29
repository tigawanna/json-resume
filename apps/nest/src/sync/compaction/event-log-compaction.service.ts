import { Inject, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { compactEventLog, type SquashResult } from "@repo/event-log";
import type { AppEnv } from "../../config/env.schema.js";
import { DRIZZLE, type DrizzleDB } from "../../database/database.module.js";

@Injectable()
export class EventLogCompactionService {
  constructor(
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
    private readonly config: ConfigService<AppEnv, true>,
  ) {}

  run({
    userId,
    retentionMs,
    dryRun,
  }: {
    userId?: string;
    retentionMs?: number;
    dryRun?: boolean;
  } = {}): Promise<SquashResult> {
    return compactEventLog({
      db: this.db,
      userId,
      retentionMs,
      dryRun,
      requireProjectionDrained:
        this.config.get("SYNC_PROJECTION_ENABLED", { infer: true }) === "true",
    });
  }
}
