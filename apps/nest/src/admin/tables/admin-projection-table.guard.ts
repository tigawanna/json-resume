import {
  CanActivate,
  ExecutionContext,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { AppEnv } from "../../config/env.schema.js";
import { collectionForTable } from "./admin-table-registry.js";

@Injectable()
export class AdminProjectionTableGuard implements CanActivate {
  constructor(private readonly config: ConfigService<AppEnv, true>) {}

  canActivate(context: ExecutionContext) {
    if (this.config.get("SYNC_PROJECTION_ENABLED", { infer: true }) === "true") return true;
    const request = context.switchToHttp().getRequest<{ params?: { table?: string } }>();
    const table = request.params?.table;
    if (table && (collectionForTable({ table }) || table === "sync_event")) {
      throw new ServiceUnavailableException(
        "Projected table maintenance is disabled while event-log-only mode is active",
      );
    }
    return true;
  }
}
