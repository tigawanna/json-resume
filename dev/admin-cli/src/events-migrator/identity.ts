import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";

export type AppUser = { id: string; email: string };

export async function resolveAppUser({
  client,
  firebaseUid,
  email,
  displayName,
  emailVerified,
  role,
}: {
  client: PoolClient;
  firebaseUid: string;
  email: string;
  displayName: string | null;
  emailVerified: boolean;
  role: string;
}): Promise<{ user: AppUser; created: boolean; linked: boolean }> {
  const mapped = await client.query<AppUser>(
    `select u.id, u.email
       from auth_identity i
       join "user" u on u.id = i.user_id
      where i.provider = 'firebase' and i.subject = $1
      limit 1`,
    [firebaseUid],
  );
  if (mapped.rows[0]) return { user: mapped.rows[0], created: false, linked: false };

  const normalized = email.trim().toLowerCase();
  const existing = await client.query<AppUser>(
    `select id, email from "user" where lower(email) = $1 limit 1`,
    [normalized],
  );
  if (existing.rows[0]) {
    await insertIdentity({ client, firebaseUid, userId: existing.rows[0].id });
    return { user: existing.rows[0], created: false, linked: true };
  }

  const id = randomUUID();
  await client.query(
    `insert into "user" (id, name, email, email_verified, role)
     values ($1, $2, $3, $4, $5)`,
    [id, displayName?.trim() || normalized.split("@")[0], normalized, emailVerified, role],
  );
  await insertIdentity({ client, firebaseUid, userId: id });
  return { user: { id, email: normalized }, created: true, linked: true };
}

async function insertIdentity({
  client,
  firebaseUid,
  userId,
}: {
  client: PoolClient;
  firebaseUid: string;
  userId: string;
}): Promise<void> {
  await client.query(
    `insert into auth_identity (id, provider, subject, user_id)
     values ($1, 'firebase', $2, $3)
     on conflict do nothing`,
    [randomUUID(), firebaseUid, userId],
  );
}
