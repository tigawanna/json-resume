import { Controller, Get } from "@nestjs/common";
import { ApiExcludeController } from "@nestjs/swagger";
import { SkipThrottle } from "@nestjs/throttler";
import { Public } from "../auth/helpers/auth.decorators.js";
import { ReadinessService } from "./readiness.service.js";

/** Platform probes, kept at the root and out of the product OpenAPI document. */
@ApiExcludeController()
@Controller()
export class HealthController {
  constructor(private readonly readiness: ReadinessService) {}

  @Public()
  @SkipThrottle()
  @Get("health")
  live() {
    return { status: "ok" };
  }

  @Public()
  @SkipThrottle()
  @Get("ready")
  async ready() {
    await this.readiness.check();
    return { status: "ok" };
  }
}
