import { Module } from "@nestjs/common";
import { DatabaseModule } from "../../database/database.module.js";
import { FirebaseAdminModule } from "../firebase/firebase-admin.module.js";
import { ClaimsService } from "./claims.service.js";
import { ClaimsWorker } from "./claims.worker.js";

@Module({
  imports: [DatabaseModule, FirebaseAdminModule],
  providers: [ClaimsService, ClaimsWorker],
  exports: [ClaimsService],
})
export class ClaimsModule {}
