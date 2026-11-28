import { afterAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { user } from "@repo/db/schema/auth-schema";
import { creditLedger, creditWallet } from "@repo/db/schema/credits-schema";
import { resume } from "@repo/db/schema/resume";
import { syncEvent } from "@repo/db/schema/sync-schema";
import { db } from "../../../db/client";
import { cleanupTouchedUsers, signUp } from "@api/modules/credits/tests/test-helpers";
import realEvents from "./test-fixtures/resume-projection-events.json";
import { toSyncEvent, type FixtureEvent } from "./test-fixtures/to-sync-event";
import { projectUnappliedSyncEvents } from "./project-legacy.server";

afterAll(cleanupTouchedUsers);

// A real résumé insert shape, retargeted to a fresh id and a post-startAt
// creation time so the sync is a chargeable "new résumé" rather than a legacy
// import. ids/relationships/column shapes come from the recorded event.
const insertTemplate = (realEvents as { events: FixtureEvent[] }).events.find(
  (event) => event.collectionId === "resume" && event.type === "insert",
)!;
const POST_START_AT = Date.parse("2026-11-20T12:00:00.000Z");
const EMAIL = "journey-user@example.com";

async function syncResume(userId: string, resumeId: string) {
  await db.insert(syncEvent).values(
    toSyncEvent(
      {
        ...insertTemplate,
        key: resumeId,
        payload: {
          ...insertTemplate.payload,
          id: resumeId,
          createdAt: POST_START_AT,
          updatedAt: POST_START_AT,
        },
      },
      userId,
    ),
  );
  const result = await projectUnappliedSyncEvents(1);
  expect(result).toMatchObject({ projected: 1, failed: 0 });
}

function ledgerFor(userId: string) {
  return db.select().from(creditLedger).where(eq(creditLedger.userId, userId));
}

describe("a banned user syncing résumés at zero credits", () => {
  it("projects résumé data and records an auditable overdraft without a spend row", async () => {
    const { userId } = await signUp(EMAIL, "Journey User");
    await db.update(user).set({ banned: true }).where(eq(user.id, userId));

    const resumeId = "journey-resume-overdraft";
    await syncResume(userId, resumeId);

    const projected = await db
      .select({ id: resume.id })
      .from(resume)
      .where(eq(resume.userId, userId));
    expect(projected.map((row) => row.id)).toContain(resumeId);

    const [wallet] = await db
      .select({ monthly: creditWallet.monthlyBalance, bonus: creditWallet.bonusBalance })
      .from(creditWallet)
      .where(eq(creditWallet.userId, userId))
      .limit(1);
    expect(wallet).toEqual({ monthly: 0, bonus: 0 });

    const rows = await ledgerFor(userId);
    const overdrafts = rows.filter((row) => row.type === "resume_overdraft");
    expect(overdrafts).toHaveLength(1);
    expect(overdrafts[0]).toMatchObject({
      resumeId,
      idempotencyKey: `resume:${resumeId}`,
      amount: 0,
    });
    expect(rows.some((row) => row.type === "resume_spend")).toBe(false);
  });
});
