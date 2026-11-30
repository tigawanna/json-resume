import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { CREDIT_POLICY } from "@repo/isomorphic/credits-policy";
import { EntitlementsService } from "../auth/entitlements/entitlements.service.js";
import type { UserWithRole } from "../auth/helpers/utils.js";
import type { AppEnv } from "../config/env.schema.js";
import { CreditsService } from "../credits/credits.service.js";

type AiUser = Pick<UserWithRole, "id" | "banned">;

export type AiAccess =
  | { ok: true; userId: string }
  | {
      ok: false;
      status: 401 | 402 | 403;
      message: string;
      code?: "PREMIUM_REQUIRED" | "INSUFFICIENT_CREDITS";
    };

@Injectable()
export class AiAccessService {
  constructor(
    private readonly config: ConfigService<AppEnv, true>,
    private readonly entitlements: EntitlementsService,
    private readonly credits: CreditsService,
  ) {}

  async resolveAccess({ current }: { current?: AiUser }): Promise<AiAccess> {
    if (current?.banned) return { ok: false, status: 401, message: this.signInMessage() };
    if (!current) {
      if (this.config.get("HOSTED_AI_ALLOW_ANONYMOUS", { infer: true }) === "true") {
        return { ok: true, userId: "local" };
      }
      return { ok: false, status: 401, message: this.signInMessage() };
    }
    if (!(await this.entitlements.hasPremium({ userId: current.id }))) {
      return {
        ok: false,
        status: 403,
        message: "Premium access required. Join the waitlist from your profile.",
        code: "PREMIUM_REQUIRED",
      };
    }
    const wallet = await this.credits.check({ userId: current.id, action: "tailor" });
    if (wallet.available < CREDIT_POLICY.resumeCost) {
      const resetDate = new Date(wallet.resetsAt).toLocaleDateString("en", {
        month: "long",
        day: "numeric",
      });
      return {
        ok: false,
        status: 402,
        message: `You've used your résumé credits this month. Credits reset on ${resetDate}.`,
        code: "INSUFFICIENT_CREDITS",
      };
    }
    return { ok: true, userId: current.id };
  }

  private signInMessage() {
    return "Sign in to use AI. These requests run on our servers.";
  }
}
