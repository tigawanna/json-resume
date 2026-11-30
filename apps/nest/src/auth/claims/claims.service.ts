import { Inject, Injectable } from "@nestjs/common";
import { authClaimOutbox, authIdentity } from "@repo/db/postgres/schema/auth-access-schema";
import { user } from "@repo/db/postgres/schema/auth-schema";
import { and, desc, eq, gt, inArray, lt, notExists, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { DRIZZLE, type DrizzleDB } from "../../database/database.module.js";
import { FirebaseAdminService } from "../firebase/firebase-admin.service.js";
import { appClaims, assertClaimsSize } from "./claims.js";
import { deriveClaims } from "./derive-claims.js";

type ClaimsExecutor = Pick<DrizzleDB, "select" | "insert" | "update">;
type DeliveryRow = {
  id: string;
  userId: string;
  version: number;
  claims: Record<string, unknown>;
  uid: string;
};

@Injectable()
export class ClaimsService {
  constructor(
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
    private readonly firebase: FirebaseAdminService,
  ) {}

  async enqueue({ userId }: { userId: string }) {
    return this.db.transaction((tx) => this.enqueueInTransaction({ tx, userId }));
  }

  async enqueueInTransaction({ tx, userId }: { tx: ClaimsExecutor; userId: string }) {
    await tx.select({ id: user.id }).from(user).where(eq(user.id, userId)).limit(1).for("update");
    const claims = await deriveClaims({ db: tx, userId });
    assertClaimsSize({ claims });
    const [latest] = await tx
      .select({ version: authClaimOutbox.version })
      .from(authClaimOutbox)
      .where(eq(authClaimOutbox.userId, userId))
      .orderBy(desc(authClaimOutbox.version))
      .limit(1);
    const version = (latest?.version ?? 0) + 1;
    await tx
      .update(authClaimOutbox)
      .set({ status: "superseded" })
      .where(
        and(
          eq(authClaimOutbox.userId, userId),
          inArray(authClaimOutbox.status, ["pending", "failed"]),
        ),
      );
    await tx.insert(authClaimOutbox).values({ userId, version, claims });
    return { version, claims };
  }

  async enqueueAndDeliver({ userId }: { userId: string }) {
    const queued = await this.enqueue({ userId });
    return { ...queued, delivered: await this.deliverForUser({ userId }) };
  }

  async deliverForUser({ userId }: { userId: string }) {
    const [row] = await this.latestDeliveries({ userId });
    return row ? this.deliverRow({ row }) : false;
  }

  async deliverPending({ limit = 20 }: { limit?: number } = {}) {
    const rows = await this.latestDeliveries();
    let delivered = 0;
    for (const row of rows.slice(0, limit)) {
      if (await this.deliverRow({ row })) delivered += 1;
    }
    return delivered;
  }

  private async latestDeliveries({ userId }: { userId?: string } = {}) {
    const newer = alias(authClaimOutbox, "newer_auth_claim_outbox");
    const newerPending = this.db
      .select({ version: newer.version })
      .from(newer)
      .where(
        and(
          eq(newer.userId, authClaimOutbox.userId),
          inArray(newer.status, ["pending", "failed"]),
          gt(newer.version, authClaimOutbox.version),
        ),
      )
      .limit(1);
    return this.db
      .select({
        id: authClaimOutbox.id,
        userId: authClaimOutbox.userId,
        version: authClaimOutbox.version,
        claims: authClaimOutbox.claims,
        uid: authIdentity.subject,
      })
      .from(authClaimOutbox)
      .innerJoin(
        authIdentity,
        and(eq(authIdentity.userId, authClaimOutbox.userId), eq(authIdentity.provider, "firebase")),
      )
      .where(
        and(
          userId ? eq(authClaimOutbox.userId, userId) : undefined,
          or(
            inArray(authClaimOutbox.status, ["pending", "failed"]),
            and(
              eq(authClaimOutbox.status, "delivering"),
              lt(authClaimOutbox.availableAt, new Date(Date.now() - 300_000)),
            ),
          ),
          notExists(newerPending),
        ),
      )
      .orderBy(authClaimOutbox.userId, desc(authClaimOutbox.version))
      .limit(userId ? 1 : 100);
  }

  private async deliverRow({ row }: { row: DeliveryRow }) {
    const [claimed] = await this.db
      .update(authClaimOutbox)
      .set({
        status: "delivering",
        attempts: sql`${authClaimOutbox.attempts} + 1`,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(authClaimOutbox.id, row.id),
          inArray(authClaimOutbox.status, ["pending", "failed", "delivering"]),
        ),
      )
      .returning({ id: authClaimOutbox.id });
    if (!claimed) return false;

    try {
      await this.firebase.setCustomClaims({ uid: row.uid, claims: appClaims.parse(row.claims) });
      await this.repairNewerDelivery({ row });
      await this.db
        .update(authClaimOutbox)
        .set({ status: "delivered", deliveredAt: new Date(), lastError: null })
        .where(eq(authClaimOutbox.id, row.id));
      return true;
    } catch (error: unknown) {
      await this.db
        .update(authClaimOutbox)
        .set({
          status: "failed",
          availableAt: new Date(Date.now() + 30_000),
          lastError: error instanceof Error ? error.message.slice(0, 500) : "Unknown error",
        })
        .where(eq(authClaimOutbox.id, row.id));
      return false;
    }
  }

  private async repairNewerDelivery({ row }: { row: DeliveryRow }) {
    const [newer] = await this.db
      .select({ version: authClaimOutbox.version, claims: authClaimOutbox.claims })
      .from(authClaimOutbox)
      .where(
        and(
          eq(authClaimOutbox.userId, row.userId),
          eq(authClaimOutbox.status, "delivered"),
          gt(authClaimOutbox.version, row.version),
        ),
      )
      .orderBy(desc(authClaimOutbox.version))
      .limit(1);
    if (newer) {
      await this.firebase.setCustomClaims({
        uid: row.uid,
        claims: appClaims.parse(newer.claims),
      });
    }
  }
}
