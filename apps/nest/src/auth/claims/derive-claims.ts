import { user } from "@repo/db/postgres/schema/auth-schema";
import { creditWallet, waitlistEntry } from "@repo/db/postgres/schema/credits-schema";
import { userEntitlement } from "@repo/db/postgres/schema/auth-access-schema";
import { and, desc, eq, gt, isNull, or } from "drizzle-orm";
import type { DrizzleDB } from "../../database/database.module.js";
import { appClaims, CLAIM_VERSION, type AppClaims } from "./claims.js";

type ClaimsExecutor = Pick<DrizzleDB, "select">;

export async function deriveClaims({
  db,
  userId,
  now = new Date(),
}: {
  db: ClaimsExecutor;
  userId: string;
  now?: Date;
}): Promise<AppClaims> {
  const [row] = await db
    .select({
      role: user.role,
      premium: {
        source: userEntitlement.source,
        tier: userEntitlement.tier,
      },
      waitlist: { id: waitlistEntry.id },
      wallet: {
        monthly: creditWallet.monthlyBalance,
        bonus: creditWallet.bonusBalance,
      },
    })
    .from(user)
    .leftJoin(
      userEntitlement,
      and(
        eq(userEntitlement.userId, user.id),
        eq(userEntitlement.code, "premium"),
        eq(userEntitlement.status, "active"),
        or(isNull(userEntitlement.expiresAt), gt(userEntitlement.expiresAt, now)),
      ),
    )
    .leftJoin(
      waitlistEntry,
      and(
        eq(waitlistEntry.status, "joined"),
        or(eq(waitlistEntry.userId, user.id), eq(waitlistEntry.email, user.email)),
      ),
    )
    .leftJoin(creditWallet, eq(creditWallet.userId, user.id))
    .where(eq(user.id, userId))
    .orderBy(desc(userEntitlement.startsAt))
    .limit(1);

  if (!row) throw new Error(`Cannot derive claims for missing user ${userId}`);
  const premium = row.premium?.source
    ? { source: row.premium.source, tier: row.premium.tier }
    : null;
  const available = (row.wallet?.monthly ?? 0) + (row.wallet?.bonus ?? 0);

  return appClaims.parse({
    entitlements: premium ? ["premium"] : [],
    premium,
    waitlist: Boolean(row.waitlist?.id),
    creditsAvailable: available > 0,
    claimVersion: CLAIM_VERSION,
    appRole: readAdminRole({ role: row.role }),
  });
}

function readAdminRole({ role }: { role: string | null }) {
  const roles = (role ?? "").split(",").map((value) => value.trim());
  return roles.includes("admin") ? "admin" : null;
}
