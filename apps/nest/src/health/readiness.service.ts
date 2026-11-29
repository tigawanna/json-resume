import {
  Inject,
  Injectable,
  ServiceUnavailableException,
  type BeforeApplicationShutdown,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { sql } from "drizzle-orm";
import type { AppEnv } from "../config/env.schema.js";
import { DRIZZLE, type DrizzleDB } from "../database/database.module.js";

const READINESS_QUERY_TIMEOUT_MS = 1_500;

/** Flips as soon as a shutdown signal arrives, before the HTTP server starts closing. */
@Injectable()
export class ReadinessService implements BeforeApplicationShutdown {
  private shuttingDown = false;

  constructor(
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
    private readonly config: ConfigService<AppEnv, true>,
  ) {}

  beforeApplicationShutdown() {
    this.markShuttingDown();
  }

  markShuttingDown() {
    this.shuttingDown = true;
  }

  get isShuttingDown() {
    return this.shuttingDown;
  }

  async check() {
    if (this.shuttingDown) throw new ServiceUnavailableException("shutting down");
    const projectionEnabled =
      this.config.get("SYNC_PROJECTION_ENABLED", { infer: true }) === "true";
    let ready: boolean;
    try {
      ready = await this.queryReadiness({ projectionEnabled });
    } catch {
      throw new ServiceUnavailableException("database unavailable");
    }
    if (!ready) throw new ServiceUnavailableException("database unavailable");
  }

  private async queryReadiness({ projectionEnabled }: { projectionEnabled: boolean }) {
    if (!projectionEnabled) return this.queryEventLogReadiness();
    return this.queryProjectionReadiness();
  }

  private async queryEventLogReadiness() {
    const result = await this.db.transaction(async (tx) => {
      await tx.execute(
        sql`select set_config('statement_timeout', ${String(READINESS_QUERY_TIMEOUT_MS)}, true)`,
      );
      return tx.execute<{ ready: boolean }>(sql`
        select
          to_regclass('public.sync_event') is not null
          and to_regclass('public.sync_backend') is not null
          and to_regclass('public.sync_squash_state') is not null
          as ready
      `);
    });
    return result.rows[0]?.ready === true;
  }

  private async queryProjectionReadiness() {
    const result = await this.db.transaction(async (tx) => {
      await tx.execute(
        sql`select set_config('statement_timeout', ${String(READINESS_QUERY_TIMEOUT_MS)}, true)`,
      );
      return tx.execute<{ ready: boolean }>(sql`
        select
          to_regprocedure('public.projection_table_for(text)') is not null
          and to_regprocedure('public.projection_skip_collection(text)') is not null
          and to_regprocedure('public.materialize_sync_event(sync_event)') is not null
          and to_regprocedure('public.harvest_pending(integer)') is not null
          and to_regprocedure('public.requeue_failed_events(text)') is not null
          and to_regprocedure('public.claim_projection_charges(integer)') is not null
          and to_regclass('public.sync_event') is not null
          and to_regclass('public.sync_backend') is not null
          and to_regclass('public.sync_projection_charge') is not null
          and (
            select count(*) = 3
            from information_schema.columns
            where table_schema = 'public'
              and table_name = 'sync_event'
              and column_name in ('projection_attempts', 'projection_failed_at', 'projection_error')
          )
          and (
            select count(*) = 1
            from information_schema.columns
            where table_schema = 'public'
              and table_name = 'sync_backend'
              and column_name = 'last_projected_seq'
          )
          and (
            select count(*) = 6
            from information_schema.columns
            where table_schema = 'public'
              and table_name = 'sync_projection_charge'
              and column_name in (
                'event_id', 'attempts', 'available_at', 'locked_until', 'completed_at', 'last_error'
              )
          ) as ready
      `);
    });
    return result.rows[0]?.ready === true;
  }
}
