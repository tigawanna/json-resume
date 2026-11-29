import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AI_RATE_LIMITS } from '../../src/ai/ai.constants.js';
import type { AppEnv } from '../../src/config/env.schema.js';
import { createTestApp } from '../support/create-test-app.js';
import { personas } from '../support/personas.js';

const dashboardPath = '/api/ai/dashboard-assistant';
const resumePath = '/api/ai/event-sourced-resume-tailor';

describe('AI throttling', () => {
  let app: INestApplication<App>;
  let closeDatabase: () => Promise<void>;
  let frontendOrigin: string;

  beforeAll(async () => {
    const started = await createTestApp({ throttle: true });
    app = started.app;
    closeDatabase = started.close;
    frontendOrigin = app
      .get(ConfigService<AppEnv, true>)
      .get('FRONTEND_URL', { infer: true });
  });

  afterAll(async () => {
    await app.close();
    await closeDatabase();
  });

  it('uses separate per-user dashboard budgets and keeps preflight unthrottled', async () => {
    for (let hit = 0; hit < AI_RATE_LIMITS.dashboardAssistant.limit; hit += 1) {
      await request(app.getHttpServer())
        .post(dashboardPath)
        .set('Origin', frontendOrigin)
        .set('x-mock-user', personas.member.id)
        .send({})
        .expect(400);
    }
    await request(app.getHttpServer())
      .post(dashboardPath)
      .set('Origin', frontendOrigin)
      .set('x-mock-user', personas.member.id)
      .send({})
      .expect(429);
    await request(app.getHttpServer())
      .post(dashboardPath)
      .set('Origin', frontendOrigin)
      .set('x-mock-user', personas.admin.id)
      .send({})
      .expect(400);
    await request(app.getHttpServer())
      .options(dashboardPath)
      .set('Origin', frontendOrigin)
      .expect(204);
  });

  it('uses a per-IP budget for anonymous resume tailoring', async () => {
    for (let hit = 0; hit < AI_RATE_LIMITS.resumeTailor.limit; hit += 1) {
      await request(app.getHttpServer())
        .post(resumePath)
        .set('Origin', frontendOrigin)
        .send({})
        .expect(401);
    }
    await request(app.getHttpServer())
      .post(resumePath)
      .set('Origin', frontendOrigin)
      .send({})
      .expect(429);
    await request(app.getHttpServer())
      .options(resumePath)
      .set('Origin', frontendOrigin)
      .expect(204);
  });
});
