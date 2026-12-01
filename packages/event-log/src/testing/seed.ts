import { user } from "@repo/db/postgres/schema/auth-schema";
import { syncEvent } from "@repo/db/postgres/schema/sync-schema";
import type { EventLogDb } from "../database/types.js";

export async function seedUser({ db, id }: { db: EventLogDb; id: string }) {
  await db.insert(user).values({
    id,
    name: id,
    email: `${id}@event-log.test`,
    emailVerified: true,
  });
}

export async function seedEvent({
  db,
  userId,
  key,
  collectionId = "resume",
  type = "insert",
  payload,
  serverTimestamp,
  projectedAt,
}: {
  db: EventLogDb;
  userId: string;
  key: string;
  collectionId?: string;
  type?: "insert" | "update" | "delete";
  payload: Record<string, unknown>;
  serverTimestamp: Date;
  projectedAt?: Date | null;
}) {
  const [row] = await db
    .insert(syncEvent)
    .values({
      eventId: crypto.randomUUID(),
      userId,
      collectionId,
      type,
      key,
      payload,
      previous: null,
      txId: `test-${crypto.randomUUID()}`,
      clientId: "test-client",
      schemaVersion: 1,
      clientTimestamp: serverTimestamp.getTime(),
      serverTimestamp,
      projectedAt,
    })
    .returning();
  if (!row) throw new Error("failed to insert sync event");
  return row;
}

export function fullRow({ id, name }: { id: string; name: string }) {
  return { id, createdAt: 1, updatedAt: 2, name };
}
