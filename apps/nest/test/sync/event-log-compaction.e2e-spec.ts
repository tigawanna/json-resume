import type { INestApplication } from "@nestjs/common";
import { syncEvent, syncSquashState } from "@repo/db/postgres/schema/sync-schema";
import { and, eq } from "drizzle-orm";
import type { App } from "supertest/types.js";
import type { DrizzleDB } from "../../src/database/database.module.js";
import { EventLogCompactionService } from "../../src/sync/compaction/event-log-compaction.service.js";
import { createTestApp } from "../support/create-test-app.js";
import { personas } from "../support/personas.js";
import { seedSyncEvent } from "../support/seed-sync-event.js";

describe("event-log compaction", () => {
  let app: INestApplication<App>;
  let db: DrizzleDB;
  let closeDatabase: () => Promise<void>;

  beforeAll(async () => {
    const started = await createTestApp({ projectionEnabled: false });
    app = started.app;
    db = started.db;
    closeDatabase = started.close;
  });

  afterAll(async () => {
    await app.close();
    await closeDatabase();
  });

  it("compacts expired full snapshots but preserves partial chains and markers", async () => {
    const old = new Date(Date.now() - 48 * 60 * 60 * 1000);
    const now = new Date();
    const full = (name: string) => ({
      id: "full-snapshot",
      userId: personas.member.id,
      name,
      createdAt: 1,
      updatedAt: 2,
    });
    await seedSyncEvent({
      db,
      userId: personas.member.id,
      key: "full-snapshot",
      payload: full("One"),
      serverTimestamp: old,
    });
    await seedSyncEvent({
      db,
      userId: personas.member.id,
      key: "full-snapshot",
      type: "update",
      payload: full("Two"),
      serverTimestamp: old,
    });
    await seedSyncEvent({
      db,
      userId: personas.member.id,
      key: "full-snapshot",
      type: "update",
      payload: full("Current"),
      serverTimestamp: now,
    });
    await seedSyncEvent({
      db,
      userId: personas.member.id,
      key: "partial-chain",
      payload: { ...full("Base"), id: "partial-chain" },
      serverTimestamp: old,
    });
    await seedSyncEvent({
      db,
      userId: personas.member.id,
      key: "partial-chain",
      type: "update",
      payload: { name: "Partial" },
      serverTimestamp: old,
    });
    await seedSyncEvent({
      db,
      userId: personas.member.id,
      key: "deleted-row",
      payload: { ...full("Gone"), id: "deleted-row" },
      serverTimestamp: old,
    });
    await seedSyncEvent({
      db,
      userId: personas.member.id,
      key: "deleted-row",
      type: "delete",
      payload: { id: "deleted-row" },
      serverTimestamp: old,
    });
    await seedSyncEvent({
      db,
      userId: personas.member.id,
      key: personas.member.id,
      collectionId: "__sync_reset__",
      payload: {},
      serverTimestamp: old,
    });

    const compactor = app.get(EventLogCompactionService);
    const preview = await compactor.run({ retentionMs: 60 * 60 * 1000, dryRun: true });
    expect(preview.removed).toBe(3);
    const result = await compactor.run({ retentionMs: 60 * 60 * 1000 });
    expect(result.removed).toBe(3);
    expect(await rowsFor("full-snapshot")).toHaveLength(1);
    expect(await rowsFor("partial-chain")).toHaveLength(2);
    expect(await rowsFor("deleted-row")).toHaveLength(1);
    expect(await rowsFor(personas.member.id)).toHaveLength(1);
    expect(
      await db.select().from(syncSquashState).where(eq(syncSquashState.userId, personas.member.id)),
    ).toHaveLength(1);
    expect((await compactor.run({ retentionMs: 60 * 60 * 1000 })).removed).toBe(0);
  });

  function rowsFor(key: string) {
    return db
      .select()
      .from(syncEvent)
      .where(and(eq(syncEvent.userId, personas.member.id), eq(syncEvent.key, key)));
  }
});
