import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { applicationDefault, getApp, getApps, initializeApp } from "firebase-admin/app";
import { getAuth, type DecodedIdToken } from "firebase-admin/auth";
import type { AppEnv } from "../../config/env.schema.js";
import type { AppClaims } from "../claims/claims.js";

@Injectable()
export class FirebaseAdminService {
  constructor(private readonly config: ConfigService<AppEnv, true>) {
    const emulatorHost = this.config.get("FIREBASE_AUTH_EMULATOR_HOST", { infer: true });
    if (emulatorHost) process.env.FIREBASE_AUTH_EMULATOR_HOST = emulatorHost;
  }

  verifyIdToken({
    token,
    checkRevoked = false,
  }: {
    token: string;
    checkRevoked?: boolean;
  }): Promise<DecodedIdToken> {
    return getAuth(this.app()).verifyIdToken(token, checkRevoked);
  }

  /** Merge app-owned claims so unrelated Firebase claims are not destroyed. */
  async setCustomClaims({ uid, claims }: { uid: string; claims: AppClaims }) {
    const auth = getAuth(this.app());
    const record = await auth.getUser(uid);
    const merged = { ...record.customClaims, ...claims };
    const bytes = Buffer.byteLength(JSON.stringify(merged), "utf8");
    if (bytes > 1_000) {
      throw new Error(`Merged Firebase custom claims exceed 1000 bytes (${bytes})`);
    }
    await auth.setCustomUserClaims(uid, merged);
  }

  private app() {
    if (getApps().length > 0) return getApp();
    const projectId = this.config.get("FIREBASE_PROJECT_ID", { infer: true });
    if (!projectId) throw new Error("FIREBASE_PROJECT_ID is required for Firebase Admin");
    const emulatorHost = this.config.get("FIREBASE_AUTH_EMULATOR_HOST", { infer: true });
    return initializeApp({
      projectId,
      ...(emulatorHost ? {} : { credential: applicationDefault() }),
    });
  }
}
