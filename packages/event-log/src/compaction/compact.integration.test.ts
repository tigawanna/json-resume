import { syncEvent, syncSquashState } from "@repo/db/postgres/schema/sync-schema";
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { EventLogDb } from "../database/types.js";
import { createTestDatabase } from "../testing/database.js";
import { fullRow, seedEvent, seedUser } from "../testing/seed.js";
import {
  seedVolumeUsers,
  VOLUME_EVENTS_PER_USER,
  VOLUME_KEYS_PER_USER,
} from "../testing/volume.js";
import { candidateUserIds } from "./candidates.js";
import { compactEventLog } from "./compact.js";

const hour = 60 * 60 * 1000;
const old = () => new Date(Date.now() - 48 * hour);
const recent = () => new Date();

describe("event-log compaction", () => {
  let db: EventLogDb;
  let close: () => Promise<void>;

  beforeAll(async () => {
    const started = await createTestDatabase();
    db = started.db;
    close = async () => {
      await started.close();
    };
  });

  afterAll(async () => {
    await close();
  });

  it("skips users whose only events are still inside the retention window", async () => {
    await seedUser({ db, id: "fresh-user" });
    await seedUser({ db, id: "expired-user" });
    await seedEvent({
      db,
      userId: "fresh-user",
      key: "row",
      payload: fullRow({ id: "row", name: "Fresh", userId: "fresh-user" }),
      serverTimestamp: recent(),
    });
    await seedEvent({
      db,
      userId: "expired-user",
      key: "row",
      payload: fullRow({ id: "row", name: "Old", userId: "expired-user" }),
      serverTimestamp: old(),
    });
    const ids = await candidateUserIds({ db, before: Date.now() - hour, limit: 10 });
    expect(ids).toEqual(["expired-user"]);
  });

  it("loads an older full row when the window starts on a partial update", async () => {
    const userId = "partial-history";
    await seedUser({ db, id: userId });
    const base = await seedEvent({
      db,
      userId,
      key: "kept",
      payload: fullRow({ id: "kept", name: "Base", userId }),
      serverTimestamp: old(),
    });
    await db.insert(syncSquashState).values({
      userId,
      squashedThroughSeq: base.globalSeq,
      squashedAt: null,
      removedEvents: 0,
    });
    await seedEvent({
      db,
      userId,
      key: "kept",
      type: "update",
      payload: { name: "Partial" },
      serverTimestamp: old(),
    });
    const result = await compactEventLog({ db, userId, retentionMs: hour });
    expect(result.scanned).toBe(2);
    const kept = await db
      .select()
      .from(syncEvent)
      .where(and(eq(syncEvent.userId, userId), eq(syncEvent.key, "kept")));
    expect(kept).toHaveLength(2);
    const [state] = await db
      .select()
      .from(syncSquashState)
      .where(eq(syncSquashState.userId, userId));
    expect(state?.squashedAt).toBeTruthy();
    expect(state?.removedEvents).toBe(result.removed);
  });

  it("does not advance past an unprojected event when draining is required", async () => {
    const userId = "pinned-projection";
    await seedUser({ db, id: userId });
    const first = await seedEvent({
      db,
      userId,
      key: "a",
      payload: fullRow({ id: "a", name: "One", userId }),
      serverTimestamp: old(),
      projectedAt: old(),
    });
    const pending = await seedEvent({
      db,
      userId,
      key: "b",
      payload: fullRow({ id: "b", name: "Pending", userId }),
      serverTimestamp: old(),
      projectedAt: null,
    });
    await seedEvent({
      db,
      userId,
      key: "c",
      payload: fullRow({ id: "c", name: "Later", userId }),
      serverTimestamp: old(),
      projectedAt: old(),
    });
    await compactEventLog({ db, userId, retentionMs: hour, requireProjectionDrained: true });
    const stillPending = await db
      .select()
      .from(syncEvent)
      .where(and(eq(syncEvent.userId, userId), eq(syncEvent.key, "b")));
    expect(stillPending).toHaveLength(1);
    const [state] = await db
      .select()
      .from(syncSquashState)
      .where(eq(syncSquashState.userId, userId));
    expect(state?.squashedThroughSeq).toBe(first.globalSeq);
    expect(state?.squashedThroughSeq).toBeLessThan(pending.globalSeq);
  });

  it("collapses 100 users of full-row résumé histories to one snapshot per entity", async () => {
    const userIds = await seedVolumeUsers({ db, users: 100 });
    const result = await compactEventLog({
      db,
      retentionMs: hour,
      maxUsers: 500,
      timeBudgetMs: 120_000,
    });
    expect(result.removed).toBe(userIds.length * (VOLUME_EVENTS_PER_USER - VOLUME_KEYS_PER_USER));
    const remaining = await db
      .select({ userId: syncEvent.userId, key: syncEvent.key })
      .from(syncEvent)
      .where(inArray(syncEvent.userId, userIds));
    const counts = new Map<string, number>();
    for (const row of remaining) {
      const entityId = `${row.userId}:${row.key}`;
      counts.set(entityId, (counts.get(entityId) ?? 0) + 1);
    }
    expect(counts.size).toBe(userIds.length * VOLUME_KEYS_PER_USER);
    for (const [entityId, count] of counts) {
      expect(count, entityId).toBe(1);
    }
  });
});
