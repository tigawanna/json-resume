import { Inject, Injectable } from "@nestjs/common";
import { CREDIT_POLICY } from "@repo/isomorphic/credits-policy";
import { creditLedger, creditWallet } from "@repo/db/postgres/schema/credits-schema";
import { eq } from "drizzle-orm";
import { DRIZZLE, type DrizzleDB } from "../database/database.module.js";
import { ensureMonthlyAllocation, type CreditsPolicy } from "./allocate.js";
import { hasJoinedWaitlist } from "./eligibility.js";
import { nextResetAt } from "./period.js";

export const CREDITS_POLICY = Symbol("CREDITS_POLICY");

export type CreditsView = {
  monthly: number;
  bonus: number;
  available: number;
  monthlyPeriodKey: string | null;
  /** ISO instant when the monthly bucket resets. */
  resetsAt: string;
  waitlistJoined: boolean;
  policy: CreditsPolicy;
};

@Injectable()
export class CreditsService {
  constructor(
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
    @Inject(CREDITS_POLICY) readonly policy: CreditsPolicy,
  ) {}

  allocation({ userId, now }: { userId: string; now?: Date }) {
    return ensureMonthlyAllocation({ db: this.db, userId, policy: this.policy, now });
  }

  /** Grant this period once when a user becomes eligible after an earlier zero-allocation read. */
  async grantCurrentPeriodIfMissing({ userId }: { userId: string }) {
    const periodKey = new Date().toISOString().slice(0, 7);
    const idempotencyKey = `monthly-grant:${userId}:${periodKey}`;
    return this.db.transaction(async (tx) => {
      await tx.insert(creditWallet).values({ userId }).onConflictDoNothing();
      const [wallet] = await tx
        .select()
        .from(creditWallet)
        .where(eq(creditWallet.userId, userId))
        .limit(1)
        .for("update");
      if (!wallet) throw new Error("Failed to create credit wallet");
      const [existing] = await tx
        .select({ id: creditLedger.id })
        .from(creditLedger)
        .where(eq(creditLedger.idempotencyKey, idempotencyKey))
        .limit(1);
      if (existing || (wallet.monthlyPeriodKey === periodKey && wallet.monthlyBalance > 0)) {
        return { wallet, granted: false };
      }
      await tx.insert(creditLedger).values({
        userId,
        bucket: "monthly",
        type: "monthly_grant",
        amount: this.policy.monthlyCredits,
        periodKey,
        idempotencyKey,
      });
      const [updated] = await tx
        .update(creditWallet)
        .set({
          monthlyBalance: wallet.monthlyBalance + this.policy.monthlyCredits,
          monthlyPeriodKey: periodKey,
        })
        .where(eq(creditWallet.userId, userId))
        .returning();
      return { wallet: updated ?? wallet, granted: true };
    });
  }

  /** Pre-flight check: allocate the current month, then report without spending. */
  async check({
    userId,
    action: _action,
  }: {
    userId: string;
    action: 'create' | 'clone' | 'import' | 'tailor';
  }) {
    const { wallet } = await this.allocation({ userId });
    return {
      available: wallet.monthlyBalance + wallet.bonusBalance,
      monthly: wallet.monthlyBalance,
      bonus: wallet.bonusBalance,
      resetsAt: nextResetAt({ date: new Date() }).toISOString(),
    };
  }

  async read({ userId }: { userId: string }): Promise<CreditsView> {
    const { wallet } = await this.allocation({ userId });
    const waitlistJoined = await hasJoinedWaitlist({ db: this.db, userId });
    return {
      monthly: wallet.monthlyBalance,
      bonus: wallet.bonusBalance,
      available: wallet.monthlyBalance + wallet.bonusBalance,
      monthlyPeriodKey: wallet.monthlyPeriodKey,
      resetsAt: nextResetAt({ date: new Date() }).toISOString(),
      waitlistJoined,
      policy: this.policy,
    };
  }
}

export const defaultCreditsPolicy: CreditsPolicy = CREDIT_POLICY;
