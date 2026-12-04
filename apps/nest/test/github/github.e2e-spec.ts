import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { afterAll, beforeAll, describe, it } from 'vitest';
import { createTestApp } from '../support/create-test-app.js';
import { personas } from '../support/personas.js';

describe('GitHub repository API', () => {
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

  it('requires authentication', async () => {
    await request(app.getHttpServer()).get('/api/github/repos').expect(401);
  });

  it('returns an empty result when no GitHub REST token is stored', async () => {
    await request(app.getHttpServer())
      .get('/api/github/repos')
      .set('x-mock-user', personas.member.id)
      .expect(200)
      .expect({ repos: [], hasToken: false });
    await request(app.getHttpServer())
      .get('/api/github/repos/search')
      .query({ query: 'resume' })
      .set('x-mock-user', personas.member.id)
      .expect(200)
      .expect({
        repos: [],
        totalCount: 0,
        incompleteResults: false,
        hasToken: false,
      });
  });
});
