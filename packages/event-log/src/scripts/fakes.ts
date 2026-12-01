import { schema } from "@repo/db/postgres";
import type { Resume } from "@repo/isomorphic/resume/rows";
import { uuidv7 } from "uuidv7";
import { resumeRow } from "../testing/seed.js";

type User = {
  id: string;
  name: string;
  email: string;
};

type SyncEventInsert = typeof schema.syncEvent.$inferInsert;

const USER_COUNT = 100;
const RESUMES_PER_USER = 10;
const MIN_UPDATES = 10;
const MAX_UPDATES = 20;

function randomInt({ min, max }: { min: number; max: number }) {
  return min + Math.floor(Math.random() * (max - min + 1));
}

export function makeResume({ user }: { user: User }): Resume {
  return resumeRow({
    id: uuidv7(),
    userId: user.id,
    name: `${user.name} resume`,
  });
}

function makeEvent({
  user,
  resume,
  type,
  step,
  previous,
  now,
}: {
  user: User;
  resume: Resume;
  type: "insert" | "update";
  step: number;
  previous: string | null;
  now: number;
}): SyncEventInsert {
  const eventId = crypto.randomUUID();
  const payload = resumeRow({
    id: resume.id,
    userId: user.id,
    name: resume.name,
    createdAt: now,
    updatedAt: now + step,
  });
  return {
    eventId,
    userId: user.id,
    collectionId: "resume",
    type,
    key: resume.id,
    payload,
    previous,
    txId: crypto.randomUUID(),
    clientId: `client_${user.id}`,
    schemaVersion: 1,
    clientTimestamp: now + step,
    serverTimestamp: new Date(now + step),
  };
}

export function makeEventsForResume({
  user,
  resume,
}: {
  user: User;
  resume: Resume;
}): SyncEventInsert[] {
  const now = Date.now();
  const updateCount = randomInt({ min: MIN_UPDATES, max: MAX_UPDATES });
  const created = makeEvent({
    user,
    resume,
    type: "insert",
    step: 0,
    previous: null,
    now,
  });
  const events: SyncEventInsert[] = [created];
  let previous = created.eventId;
  for (let step = 1; step <= updateCount; step += 1) {
    const event = makeEvent({
      user,
      resume,
      type: "update",
      step,
      previous,
      now,
    });
    events.push(event);
    previous = event.eventId;
  }
  return events;
}

export function buildSeed(how_many_users: number = USER_COUNT) {
  const users: User[] = Array.from({ length: how_many_users }, (_, i) => {
    return {
      id: `user_${i}`,
      name: `User ${i}`,
      email: `user${i}@example.com`,
    };
  });
  const resumes: Resume[] = [];
  const events: SyncEventInsert[] = [];
  for (const user of users) {
    const userResumes = Array.from({ length: RESUMES_PER_USER }, () => makeResume({ user }));
    resumes.push(...userResumes);
    for (const resume of userResumes) {
      events.push(...makeEventsForResume({ user, resume }));
    }
  }
  return { users, resumes, events };
}
