import { Inject, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { syncBackend, syncEvent } from "@repo/db/postgres/schema/sync-schema";
import { eq, sql } from "drizzle-orm";
import { isKnownCollectionId } from "../admin/tables/admin-table-registry.js";
import type { AppEnv } from "../config/env.schema.js";
import { DRIZZLE, type DrizzleDB } from "../database/database.module.js";
import type { OutboundEvent } from "./sync.dto.js";
import { EventLogProjectionService } from "./event-log-projection.service.js";

type Confirmed = { eventId: string; globalSeq: number };
type Failure = { eventId: string; message: string; code?: string; retryable?: boolean };

const LOCAL_ONLY_COLLECTIONS = new Set(["resumeAiChat", "resumeAiConversation", "resumeAiMessage"]);
const RESERVED_COLLECTIONS = new Set(["__sync_reset__"]);

@Injectable()
export class SyncPushService {
  constructor(
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
    private readonly projection: EventLogProjectionService,
    private readonly config: ConfigService<AppEnv, true>,
  ) {}

  async push({ userId, events }: { userId: string; events: OutboundEvent[] }) {
    const confirmed: Confirmed[] = [];
    const failed: Failure[] = [];
    const groups = new Map<string, OutboundEvent[]>();
    for (const event of events) {
      const group = groups.get(event.txId) ?? [];
      group.push(event);
      groups.set(event.txId, group);
    }
    for (const group of groups.values()) {
      await this.pushGroup({ userId, events: group, confirmed, failed });
    }
    if (this.config.get("SYNC_PROJECTION_ENABLED", { infer: true }) !== "true")
      return failed.length > 0 ? { confirmed, failed } : { confirmed };
    const projection = await this.projection.catchUp();
    const projectionPending =
      projection.pending > 0 ? { projectionPending: projection.pending } : {};
    return failed.length > 0
      ? { confirmed, failed, ...projectionPending }
      : { confirmed, ...projectionPending };
  }

  private async pushGroup({
    userId,
    events,
    confirmed,
    failed,
  }: {
    userId: string;
    events: OutboundEvent[];
    confirmed: Confirmed[];
    failed: Failure[];
  }) {
    const groupConfirmed: Confirmed[] = [];
    try {
      await this.db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock_shared(hashtext('ajr:event-log'))`);
        // Serialize sequence assignment with commit for this user. Shared locks
        // allow seq N+1 to commit before N, which creates permanent pull gaps.
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`ajr:user:${userId}`}))`);
        for (const event of events) {
          if (LOCAL_ONLY_COLLECTIONS.has(event.collectionId)) {
            groupConfirmed.push({ eventId: event.eventId, globalSeq: 0 });
            continue;
          }
          if (RESERVED_COLLECTIONS.has(event.collectionId)) {
            failed.push({
              eventId: event.eventId,
              message: "This collection is reserved",
              code: "RESERVED_COLLECTION",
              retryable: false,
            });
            continue;
          }
          if (!isKnownCollectionId(event.collectionId)) {
            failed.push({
              eventId: event.eventId,
              message: "Unknown sync collection",
              code: "UNKNOWN_COLLECTION",
              retryable: false,
            });
            continue;
          }
          const [inserted] = await tx
            .insert(syncEvent)
            .values({
              eventId: event.eventId,
              userId,
              collectionId: event.collectionId,
              type: event.type,
              key: String(event.key),
              payload: event.payload,
              previous: event.previous === undefined ? null : JSON.stringify(event.previous),
              txId: event.txId,
              clientId: event.clientId,
              schemaVersion: event.schemaVersion,
              clientTimestamp: event.timestamp,
            })
            .onConflictDoNothing({ target: syncEvent.eventId })
            .returning();
          if (inserted) {
            groupConfirmed.push({ eventId: event.eventId, globalSeq: inserted.globalSeq });
            continue;
          }
          const [existing] = await tx
            .select({ globalSeq: syncEvent.globalSeq })
            .from(syncEvent)
            .where(eq(syncEvent.eventId, event.eventId))
            .limit(1);
          groupConfirmed.push({
            eventId: event.eventId,
            globalSeq: existing?.globalSeq ?? 0,
          });
        }
      });
      confirmed.push(...groupConfirmed);
    } catch {
      for (const event of events)
        failed.push({
          eventId: event.eventId,
          message: "The event transaction failed",
          code: "TX_FAILED",
          retryable: true,
        });
    }
  }

  async backendId() {
    await this.db
      .insert(syncBackend)
      .values({ id: 1, backendId: crypto.randomUUID() })
      .onConflictDoNothing();
    const [backend] = await this.db
      .select({ backendId: syncBackend.backendId })
      .from(syncBackend)
      .where(eq(syncBackend.id, 1))
      .limit(1);
    return backend?.backendId ?? crypto.randomUUID();
  }
}
