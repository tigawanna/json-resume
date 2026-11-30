import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { AppEnv } from "../../config/env.schema.js";
import { ClaimsService } from "./claims.service.js";

@Injectable()
export class ClaimsWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger("ClaimsWorker");
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly claims: ClaimsService,
    private readonly config: ConfigService<AppEnv, true>,
  ) {}

  onModuleInit() {
    const nodeEnv = this.config.get("NODE_ENV", { infer: true });
    if (nodeEnv === "test" || this.config.get("AUTH_PROVIDER", { infer: true }) !== "firebase") {
      return;
    }
    this.timer = setInterval(() => void this.deliver(), 30_000);
    this.timer.unref();
    void this.deliver();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async deliver() {
    try {
      await this.claims.deliverPending();
    } catch (error: unknown) {
      this.logger.error(error instanceof Error ? error.message : "Claim delivery failed");
    }
  }
}
