import { Module } from "@nestjs/common";
import { DatabaseModule } from "../../database/database.module.js";
import { FirebaseAdminModule } from "../firebase/firebase-admin.module.js";
import { ClaimsService } from "./claims.service.js";

@Module({
  imports: [DatabaseModule, FirebaseAdminModule],
  providers: [ClaimsService],
  exports: [ClaimsService],
})
export class ClaimsModule {}
