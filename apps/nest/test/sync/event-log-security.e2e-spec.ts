import type { INestApplication } from '@nestjs/common';
import { creditLedger } from '@repo/db/postgres/schema/credits-schema';
import { syncEvent } from '@repo/db/postgres/schema/sync-schema';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import type { DrizzleDB } from '../../src/database/database.module.js';
import { EventLogProjectionService } from '../../src/sync/event-log-projection.service.js';
import { createTestApp } from '../support/create-test-app.js';
import { personas } from '../support/personas.js';

describe('Event projection security boundary (e2e)', () => {
  let app: INestApplication<App>;
  let db: DrizzleDB;
  let closeDatabase: () => Promise<void>;

  beforeAll(async () => {
    const started = await createTestApp();
    app = started.app;
    db = started.db;
    closeDatabase = started.close;
  });

  afterAll(async () => {
    await app.close();
    await closeDatabase();
  });

  it('rejects privileged collections at the HTTP boundary', async () => {
    await request(app.getHttpServer())
      .post('/api/sync/events')
      .set('x-mock-user', personas.member.id)
      .send([
        {
          eventId: crypto.randomUUID(),
          collectionId: 'creditLedger',
          type: 'insert',
          key: 'forged-ledger-row',
          payload: { amount: 100, idempotencyKey: 'forged' },
          txId: 'forged-credit-tx',
          clientId: 'test-client',
          schemaVersion: 1,
          timestamp: Date.now(),
        },
      ])
      .expect(400);
  });

  it('refuses to materialize privileged tables even when a row bypasses the DTO', async () => {
    const eventId = crypto.randomUUID();
    await db.insert(syncEvent).values({
      eventId,
      userId: personas.member.id,
      collectionId: 'creditLedger',
      type: 'insert',
      key: 'forged-ledger-row',
      payload: { amount: 100, bucket: 'bonus', type: 'admin_grant', idempotencyKey: 'forged' },
      txId: 'forged-credit-direct-tx',
      clientId: 'test-client',
      clientTimestamp: Date.now(),
    });

    await app.get(EventLogProjectionService).catchUp();

    const [row] = await db
      .select()
      .from(creditLedger)
      .where(eq(creditLedger.id, 'forged-ledger-row'))
      .limit(1);
    expect(row).toBeUndefined();
    const [failed] = await db
      .select({ error: syncEvent.projectionError })
      .from(syncEvent)
      .where(eq(syncEvent.eventId, eventId))
      .limit(1);
    expect(failed?.error).toContain('unmapped collection');
  });
});
