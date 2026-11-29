import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import type { AppEnv } from '../../src/config/env.schema.js';
import { createTestApp } from '../support/create-test-app.js';

describe('CSRF protection', () => {
  let app: INestApplication<App>;
  let closeDatabase: () => Promise<void>;
  let cookie: string;
  let frontendOrigin: string;

  beforeAll(async () => {
    const started = await createTestApp({ mockAuth: false });
    app = started.app;
    closeDatabase = started.close;
    frontendOrigin = app
      .get(ConfigService<AppEnv, true>)
      .get('FRONTEND_URL', { infer: true });

    const signUp = await request(app.getHttpServer())
      .post('/api/auth/sign-up/email')
      .set('Origin', frontendOrigin)
      .send({
        email: `csrf-${Date.now()}@example.com`,
        password: 'password123',
        name: 'CSRF User',
      })
      .expect(200);
    const setCookie = signUp.headers['set-cookie'];
    cookie =
      String(Array.isArray(setCookie) ? setCookie[0] : setCookie).split(
        ';',
      )[0] ?? '';
  });

  afterAll(async () => {
    await app.close();
    await closeDatabase();
  });

  it('keeps Better Auth routes under Better Auth own CSRF handling', () => {
    expect(cookie).toContain('better-auth.session_token=');
  });

  it('rejects an untrusted Origin on a cookie-authenticated Nest mutation', async () => {
    await request(app.getHttpServer())
      .post('/api/waitlist')
      .set('Cookie', cookie)
      .set('Origin', 'https://evil.example')
      .send({ email: 'csrf-blocked@example.com', consent: true })
      .expect(403)
      .expect({
        statusCode: 403,
        message: 'Cross-site request rejected',
        error: 'Forbidden',
      });
  });

  it('rejects cross-site Fetch Metadata without Origin', async () => {
    await request(app.getHttpServer())
      .post('/api/waitlist')
      .set('Cookie', cookie)
      .set('Sec-Fetch-Site', 'cross-site')
      .send({ email: 'csrf-metadata@example.com', consent: true })
      .expect(403);
  });

  it('rejects same-site Fetch Metadata without Origin', async () => {
    await request(app.getHttpServer())
      .post('/api/waitlist')
      .set('Cookie', cookie)
      .set('Sec-Fetch-Site', 'same-site')
      .send({ email: 'csrf-same-site@example.com', consent: true })
      .expect(403);
  });

  it('allows a trusted browser Origin', async () => {
    await request(app.getHttpServer())
      .post('/api/waitlist')
      .set('Cookie', cookie)
      .set('Origin', frontendOrigin)
      .set('Sec-Fetch-Site', 'same-origin')
      .send({ email: 'csrf-browser@example.com', consent: true })
      .expect(200)
      .expect({ joined: true });
  });

  it('preserves non-browser clients with no Origin or Fetch Metadata', async () => {
    await request(app.getHttpServer())
      .post('/api/waitlist')
      .set('Cookie', cookie)
      .send({ email: 'csrf-server-client@example.com', consent: true })
      .expect(200)
      .expect({ joined: true });
  });
});
