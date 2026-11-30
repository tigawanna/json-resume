import { Module } from "@nestjs/common";
import { GatewayIdentityService } from "./gateway-identity.service.js";

@Module({
  providers: [GatewayIdentityService],
  exports: [GatewayIdentityService],
})
export class GatewayIdentityModule {}
