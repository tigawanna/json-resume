import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { AppEnv } from "../config/env.schema.js";
import { EventLogProjectionService } from "./event-log-projection.service.js";

const POLL_INTERVAL_MS = 2_000;

/** Recovers committed events after crashes and drains backlogs without a client push. */
@Injectable()
export class ProjectionWorker implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(ProjectionWorker.name);
  private timer: NodeJS.Timeout | undefined;
  private current: Promise<void> | undefined;
  private stopped = false;

  constructor(
    private readonly projection: EventLogProjectionService,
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
      const result = await this.projection.catchUp();
      if (!result.drained)
        this.logger.warn(`sync.projection_worker_backlog ${JSON.stringify(result)}`);
    } catch (error: unknown) {
      this.logger.error(
        "sync.projection_worker_failed",
        error instanceof Error ? error.stack : String(error),
      );
    } finally {
      this.current = undefined;
      this.schedule({ delay: POLL_INTERVAL_MS });
    }
  }
}
