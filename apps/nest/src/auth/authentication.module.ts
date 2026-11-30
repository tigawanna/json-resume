import { Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { APP_GUARD } from "@nestjs/core";
import type { AppEnv } from "../config/env.schema.js";
import { DatabaseModule } from "../database/database.module.js";
import { FirebaseAdminModule } from "./firebase/firebase-admin.module.js";
import { GatewayIdentityModule } from "./gateway/gateway-identity.module.js";
import { AppAuthGuard } from "./helpers/app-auth.guard.js";
import { CurrentUserResolver } from "./helpers/current-user.resolver.js";
import { ADMIN_BYPASS_SECRET, MOCK_AUTH } from "./helpers/auth.constants.js";
import { IdentityModule } from "./identity/identity.module.js";
import { MeController } from "./me/me.controller.js";
import { ViewerController } from "./viewer/viewer.controller.js";

@Module({
  imports: [DatabaseModule, FirebaseAdminModule, GatewayIdentityModule, IdentityModule],
  controllers: [MeController, ViewerController],
  providers: [
    AppAuthGuard,
    CurrentUserResolver,
    { provide: APP_GUARD, useExisting: AppAuthGuard },
    { provide: MOCK_AUTH, useValue: false },
    {
      provide: ADMIN_BYPASS_SECRET,
      inject: [ConfigService],
      useFactory: (config: ConfigService<AppEnv, true>) => {
        if (config.get("NODE_ENV", { infer: true }) === "production") return undefined;
        return config.get("ADMIN_BYPASS_SECRET", { infer: true });
      },
    },
  ],
  exports: [AppAuthGuard],
})
export class AuthenticationModule {}
