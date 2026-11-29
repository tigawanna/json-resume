import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { ReadinessService } from '../../src/health/readiness.service.js';
import { createTestApp } from '../support/create-test-app.js';

describe('health probes', () => {
  let app: INestApplication<App>;
  let closeDatabase: () => Promise<void>;

  beforeAll(async () => {
    const started = await createTestApp();
    app = started.app;
    closeDatabase = started.close;
  });

  afterAll(async () => {
    await app.close();
    await closeDatabase();
  });

  it('keeps liveness independent from the database', async () => {
    await request(app.getHttpServer())
      .get('/health')
      .expect(200)
      .expect({ status: 'ok' });
  });

  it('verifies the migrated projection functions and schema', async () => {
    await request(app.getHttpServer())
      .get('/ready')
      .expect(200)
      .expect({ status: 'ok' });
  });

  it('turns readiness down as soon as shutdown is marked', async () => {
    app.get(ReadinessService).markShuttingDown();
    await request(app.getHttpServer()).get('/ready').expect(503).expect({
      statusCode: 503,
      message: 'shutting down',
      error: 'Service Unavailable',
    });
    await request(app.getHttpServer()).get('/health').expect(200);
  });
});
