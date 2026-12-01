import { user } from "@repo/db/postgres/schema/auth-schema";
import { syncEvent } from "@repo/db/postgres/schema/sync-schema";
import { uuidv7 } from "uuidv7";
import type { EventLogDb } from "../database/types.js";
import { resumeRow } from "./seed.js";

/** 3×4 + 2×6 + 2×13 = 50 events across 7 entity ids. */
export const VOLUME_CHAIN_LENGTHS = [4, 4, 4, 6, 6, 13, 13] as const;
export const VOLUME_KEYS_PER_USER = VOLUME_CHAIN_LENGTHS.length;
export const VOLUME_EVENTS_PER_USER = VOLUME_CHAIN_LENGTHS.reduce((sum, n) => sum + n, 0);

const INSERT_CHUNK = 500;
const hour = 60 * 60 * 1000;

function payloadForStep({ key, step, userId }: { key: string; step: number; userId: string }) {
  return resumeRow({
    id: key,
    userId,
    name: `${userId}-${key}-${step}`,
    createdAt: 1,
    updatedAt: 1 + step,
  });
}

export async function seedVolumeUsers({ db, users }: { db: EventLogDb; users: number }) {
  const serverTimestamp = new Date(Date.now() - 48 * hour);
  const userIds = Array.from(
    { length: users },
    (_, index) => `volume-${String(index).padStart(3, "0")}`,
  );
  await db.insert(user).values(
    userIds.map((id) => ({
      id,
      name: id,
      email: `${id}@event-log.test`,
      emailVerified: true,
    })),
  );
  const rows: {
    eventId: string;
    userId: string;
    collectionId: string;
    type: "insert" | "update";
    key: string;
    payload: Record<string, unknown>;
    previous: null;
    txId: string;
    clientId: string;
    schemaVersion: number;
    clientTimestamp: number;
    serverTimestamp: Date;
  }[] = [];
  for (const userId of userIds) {
    for (const length of VOLUME_CHAIN_LENGTHS) {
      const key = uuidv7();
      for (let step = 0; step < length; step += 1) {
        rows.push({
          eventId: crypto.randomUUID(),
          userId,
          collectionId: "resume",
          type: step === 0 ? "insert" : "update",
          key,
          payload: payloadForStep({ key, step, userId }),
          previous: null,
          txId: `test-${crypto.randomUUID()}`,
          clientId: "test-client",
          schemaVersion: 1,
          clientTimestamp: serverTimestamp.getTime() + step,
          serverTimestamp,
        });
      }
    }
  }
  for (let offset = 0; offset < rows.length; offset += INSERT_CHUNK) {
    await db.insert(syncEvent).values(rows.slice(offset, offset + INSERT_CHUNK));
  }
  return userIds;
}
