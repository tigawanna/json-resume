import {
  CanActivate,
  ExecutionContext,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { AppEnv } from "../config/env.schema.js";

@Injectable()
export class ProjectionReadModelGuard implements CanActivate {
  constructor(private readonly config: ConfigService<AppEnv, true>) {}

  canActivate(_context: ExecutionContext) {
    if (this.config.get("SYNC_PROJECTION_ENABLED", { infer: true }) === "true") return true;
    throw new ServiceUnavailableException(
      "Projected read models are disabled while event-log-only mode is active",
    );
  }
}
