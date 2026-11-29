import { Inject, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { syncEvent } from "@repo/db/postgres/schema/sync-schema";
import { eq, max, sql } from "drizzle-orm";
import type { AppEnv } from "../config/env.schema.js";
import { DRIZZLE, type DrizzleDB } from "../database/database.module.js";
import { EventLogProjectionService } from "./event-log-projection.service.js";
import type { CompactionProposal } from "./sync.dto.js";

const COMPACTION_COLLECTION = "__compaction__";
const CLIENT_ID = "compaction";

@Injectable()
export class SyncCompactionService {
  constructor(
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
    private readonly projection: EventLogProjectionService,
    private readonly config: ConfigService<AppEnv, true>,
  ) {}

  async propose({
    userId,
    proposal,
  }: {
    userId: string;
    proposal: CompactionProposal;
  }): Promise<{ status: "accepted"; events: number } | { status: "stale" }> {
    const now = Date.now();
    const values: Array<typeof syncEvent.$inferInsert> = proposal.ops.map((op) => ({
      eventId: crypto.randomUUID(),
      userId,
      collectionId: op.collectionId,
      type: op.type,
      key: op.id,
      payload: op.row,
      previous: op.type === "delete" ? JSON.stringify(op.row) : null,
      txId: proposal.compactionId,
      clientId: CLIENT_ID,
      schemaVersion: 1,
      clientTimestamp: now,
    }));
    values.push({
      eventId: crypto.randomUUID(),
      userId,
      collectionId: COMPACTION_COLLECTION,
      type: "insert",
      key: proposal.compactionId,
      payload: {
        id: proposal.compactionId,
        compactionId: proposal.compactionId,
        baseSeq: proposal.baseSeq,
        prune: proposal.prune,
        events: proposal.ops.length,
        merged: proposal.merged,
        pruned: proposal.pruned,
      },
      previous: null,
      txId: proposal.compactionId,
      clientId: CLIENT_ID,
      schemaVersion: 1,
      clientTimestamp: now,
    });
    const accepted = await this.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock_shared(hashtext('ajr:event-log'))`);
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`ajr:user:${userId}`}))`);
      const [current] = await tx
        .select({ seq: max(syncEvent.globalSeq) })
        .from(syncEvent)
        .where(eq(syncEvent.userId, userId));
      if ((current?.seq ?? 0) > proposal.baseSeq) return false;
      for (const value of values) await tx.insert(syncEvent).values(value);
      return true;
    });
    if (!accepted) return { status: "stale" };
    if (this.config.get("SYNC_PROJECTION_ENABLED", { infer: true }) === "true")
      await this.projection.catchUp();
    return { status: "accepted", events: proposal.ops.length };
  }
}
