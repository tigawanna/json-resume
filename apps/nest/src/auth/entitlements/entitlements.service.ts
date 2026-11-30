import { Inject, Injectable } from "@nestjs/common";
import { userEntitlement } from "@repo/db/postgres/schema/auth-access-schema";
import { and, eq, gt, isNull, or } from "drizzle-orm";
import { DRIZZLE, type DrizzleDB } from "../../database/database.module.js";

type EntitlementExecutor = Pick<DrizzleDB, "select" | "insert">;

@Injectable()
export class EntitlementsService {
  constructor(@Inject(DRIZZLE) private readonly db: DrizzleDB) {}

  async hasPremium({ userId, now = new Date() }: { userId: string; now?: Date }) {
    const [row] = await this.db
      .select({ id: userEntitlement.id })
      .from(userEntitlement)
      .where(
        and(
          eq(userEntitlement.userId, userId),
          eq(userEntitlement.code, "premium"),
          eq(userEntitlement.status, "active"),
          or(isNull(userEntitlement.expiresAt), gt(userEntitlement.expiresAt, now)),
        ),
      )
      .limit(1);
    return Boolean(row);
  }

  /** Idempotently grant the waitlist promotion. Call inside the waitlist transaction. */
  async grantWaitlistPremium({
    tx,
    userId,
  }: {
    tx: EntitlementExecutor;
    userId: string;
  }) {
    const active = await tx
      .select({ id: userEntitlement.id })
      .from(userEntitlement)
      .where(
        and(
          eq(userEntitlement.userId, userId),
          eq(userEntitlement.code, "premium"),
          eq(userEntitlement.source, "waitlist"),
          eq(userEntitlement.status, "active"),
        ),
      )
      .limit(1);
    if (active.length > 0) return { granted: false };

    await tx.insert(userEntitlement).values({
      userId,
      code: "premium",
      tier: "pro",
      status: "active",
      source: "waitlist",
    });
    return { granted: true };
  }
}
