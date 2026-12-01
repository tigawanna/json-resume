import { user } from "@repo/db/postgres/schema/auth-schema";
import { syncEvent } from "@repo/db/postgres/schema/sync-schema";
import { resumeSchema, type Resume } from "@repo/isomorphic/resume/rows";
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

/** Matches `resumeSchema` / `collections.resume.insert` on the web app. */
export function resumeRow({
  id,
  userId,
  name,
  createdAt = 1,
  updatedAt = 2,
}: {
  id: string;
  userId: string;
  name: string;
  createdAt?: number;
  updatedAt?: number;
}): Resume {
  return resumeSchema.parse({
    id,
    userId,
    name,
    fullName: name,
    headline: "",
    description: "",
    jobId: null,
    templateId: "classic",
    layout: null,
    searchableText: "",
    embedding: null,
    embeddingModel: null,
    createdAt,
    updatedAt,
  });
}

export function fullRow({
  id,
  name,
  userId = "test-user",
}: {
  id: string;
  name: string;
  userId?: string;
}) {
  return resumeRow({ id, userId, name });
}
