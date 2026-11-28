import { afterAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "../../../db/client";
import { user } from "@repo/db/schema/auth-schema";
import { creditLedger } from "@repo/db/schema/credits-schema";
import { ensureMonthlyAllocation } from "@api/modules/wallet";
import { cleanupTouchedUsers, FEB_2026, signUp } from "@api/modules/credits/tests/test-helpers";
import { tablesByCollection } from "./project-legacy.server";
import {
  chargeProjectedResume,
  isChargeableResumeInsert,
  type CreditChargePolicy,
} from "./resume-credit-charge";

afterAll(cleanupTouchedUsers);

const ENABLED: CreditChargePolicy = { enabled: true, startAt: undefined };
// A fixed, post-startAt instant: "now" must not decide whether a résumé is
// grandfathered, and the suite must behave the same on any clock or date.
const NOW = new Date("2026-11-20T12:00:00.000Z");

function ledgerFor(userId: string) {
  return db.select().from(creditLedger).where(eq(creditLedger.userId, userId));
}

describe("isChargeableResumeInsert", () => {
  it("charges only résumé inserts across every collection and event type", () => {
    const eventTypes = ["insert", "update", "delete"] as const;
    const cases = Object.keys(tablesByCollection).flatMap((collectionId) =>
      eventTypes.map((type) => ({
        collectionId,
        type,
        expected: collectionId === "resume" && type === "insert",
      })),
    );

    for (const { collectionId, type, expected } of cases) {
      expect(isChargeableResumeInsert(collectionId, type)).toBe(expected);
    }
  });
});

describe("chargeProjectedResume", () => {
  it("does nothing while enforcement is off", async () => {
    const { userId } = await signUp("charge-disabled@example.com", "Disabled");

    await chargeProjectedResume({
      userId,
      resumeId: "res-disabled",
      createdAt: NOW,
      policy: { enabled: false, startAt: undefined },
    });

    expect(await ledgerFor(userId)).toHaveLength(0);
  });

  it("grandfathers resumes created before CREDITS_START_AT without spending", async () => {
    const { userId } = await signUp("charge-grandfather@example.com", "Grandfather");
    const startAt = "2026-11-16T00:00:00.000Z";

    await chargeProjectedResume({
      userId,
      resumeId: "res-legacy",
      createdAt: new Date("2020-01-01T00:00:00.000Z"),
      policy: { enabled: true, startAt },
    });

    const rows = await ledgerFor(userId);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.type).toBe("resume_spend");
    expect(rows[0]!.amount).toBe(0);
    expect(rows[0]!.reason).toBe("legacy-import");
    expect(rows[0]!.resumeId).toBe("res-legacy");
  });

  it("records an overdraft instead of dropping a resume at zero credits", async () => {
    const { userId } = await signUp("charge-overdraft@example.com", "Overdraft");
    await db.update(user).set({ banned: true }).where(eq(user.id, userId));
    await ensureMonthlyAllocation({ userId, now: FEB_2026 });

    await chargeProjectedResume({
      userId,
      resumeId: "res-overdraft",
      createdAt: NOW,
      policy: ENABLED,
    });
    // A deferred retry or rebuild must not add a second overdraft row.
    await chargeProjectedResume({
      userId,
      resumeId: "res-overdraft",
      createdAt: NOW,
      policy: ENABLED,
    });

    const rows = await ledgerFor(userId);
    const overdrafts = rows.filter((row) => row.type === "resume_overdraft");
    expect(overdrafts).toHaveLength(1);
    expect(overdrafts[0]!.amount).toBe(0);
    expect(overdrafts[0]!.idempotencyKey).toBe("resume:res-overdraft");
    expect(rows.some((row) => row.type === "resume_spend")).toBe(false);
  });
});
