import type { INestApplication } from '@nestjs/common';
import { resume } from '@repo/db/postgres/schema/resume';
import { syncEvent } from '@repo/db/postgres/schema/sync-schema';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import type { DrizzleDB } from '../../src/database/database.module.js';
import { EventLogProjectionService } from '../../src/sync/event-log-projection.service.js';
import { createTestApp } from '../support/create-test-app.js';
import { personas } from '../support/personas.js';

describe('Postgres event-log harvester (e2e)', () => {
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

  it('materializes pushed events through the harvester', async () => {
    await request(app.getHttpServer())
      .post('/api/sync/events')
      .set('x-mock-user', personas.member.id)
      .send([
        {
          eventId: crypto.randomUUID(),
          collectionId: 'resume',
          type: 'insert',
          key: 'harvested-resume',
          payload: {
            id: 'harvested-resume',
            userId: personas.member.id,
            name: 'Harvested resume',
          },
          previous: null,
          txId: 'harvest-tx-1',
          clientId: 'test-client',
          schemaVersion: 1,
          timestamp: Date.now(),
        },
      ])
      .expect(200);

    const [row] = await db
      .select()
      .from(resume)
      .where(eq(resume.id, 'harvested-resume'))
      .limit(1);
    expect(row).toMatchObject({ userId: personas.member.id, name: 'Harvested resume' });
  });

  it('records unmapped collections in the outbox and requeues them', async () => {
    const eventId = crypto.randomUUID();
    await db.insert(syncEvent).values({
      eventId,
      userId: personas.member.id,
      collectionId: 'notATable',
      type: 'insert',
      key: 'bad-row',
      payload: { id: 'bad-row' },
      txId: 'bad-tx',
      clientId: 'test-client',
      clientTimestamp: Date.now(),
    });

    const projected = await app.get(EventLogProjectionService).catchUp();
    expect(projected.processed).toBeGreaterThanOrEqual(1);
    expect(projected.drained).toBe(true);

    const failedResult = await db.execute<{
      event_id: string;
      projection_attempts: number;
      projection_error: string | null;
    }>(sql`
      select event_id, projection_attempts, projection_error
      from sync_event
      where projection_failed_at is not null and event_id = ${eventId}
    `);
    const [failed] = failedResult.rows;
    expect(failed).toMatchObject({
      event_id: eventId,
      projection_attempts: 3,
    });
    expect(failed?.projection_error).toContain('unmapped collection');

    const requeued = await app
      .get(EventLogProjectionService)
      .requeueFailed({ userId: personas.member.id });
    expect(requeued).toBe(1);
    const clearedResult = await db.execute<{ n: number }>(sql`
      select count(*)::int as n
      from sync_event
      where projection_failed_at is not null and event_id = ${eventId}
    `);
    expect(clearedResult.rows[0]?.n).toBe(0);
  });
});
