export type DumpUser = { id: string; email: string };
export type DumpEvent = {
  event_id: string;
  user_id: string;
  collection_id: string;
  type: string;
  key: string;
  payload: unknown;
  previous: string | null;
  tx_id: string;
  client_id: string;
  schema_version: number;
  client_timestamp: number;
  server_timestamp: number;
  global_seq: number;
};

type SqliteDb = {
  prepare: (sql: string) => {
    get: (...params: unknown[]) => unknown;
    all: (...params: unknown[]) => unknown[];
  };
  close: () => void;
};

async function openReadonly({ path }: { path: string }): Promise<SqliteDb> {
  const { DatabaseSync } = await import("node:sqlite");
  return new DatabaseSync(path, { readOnly: true }) as unknown as SqliteDb;
}

export async function loadDumpEvents({
  path,
  email,
}: {
  path: string;
  email: string | null;
}): Promise<{ dumpUser: DumpUser; events: DumpEvent[] }> {
  const db = await openReadonly({ path });
  try {
    const dumpUser = email
      ? (db.prepare("select id, email from user where lower(email) = lower(?)").get(email) as
          | DumpUser
          | undefined)
      : (db
          .prepare(
            `select u.id, u.email
               from user u
               join sync_event e on e.user_id = u.id
              group by u.id
              order by count(*) desc
              limit 1`,
          )
          .get() as DumpUser | undefined);

    if (!dumpUser?.id || !dumpUser.email) {
      throw new Error(
        email ? `No dump user with email ${email}` : "No dump user owns sync_event rows",
      );
    }

    const events = db
      .prepare(
        `select event_id, user_id, collection_id, type, key, payload, previous,
                tx_id, client_id, schema_version, client_timestamp, server_timestamp, global_seq
           from sync_event
          where user_id = ?
          order by global_seq asc`,
      )
      .all(dumpUser.id) as DumpEvent[];

    return { dumpUser, events };
  } finally {
    db.close();
  }
}
