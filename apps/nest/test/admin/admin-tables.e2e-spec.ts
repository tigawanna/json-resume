import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { createTestApp } from '../support/create-test-app.js';
import { personas } from '../support/personas.js';

describe('admin table browser reads', () => {
  let app: INestApplication<App>;
  let closeDatabase: () => Promise<void>;
  const admin = { 'x-mock-user': personas.admin.id };

  beforeAll(async () => {
    const started = await createTestApp();
    app = started.app;
    closeDatabase = started.close;
  });

  afterAll(async () => {
    await app.close();
    await closeDatabase();
  });

  it('requires an unbanned admin on every table route', async () => {
    await request(app.getHttpServer()).get('/api/admin/tables').expect(401);
    await request(app.getHttpServer())
      .get('/api/admin/tables')
      .set('x-mock-user', personas.member.id)
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/admin/tables')
      .set('x-mock-user', personas.noRole.id)
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/admin/tables')
      .set('x-mock-user', personas.bannedAdmin.id)
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/admin/tables')
      .set('x-mock-user', personas.multiRole.id)
      .expect(200);
  });

  it('lists Postgres tables with columns and counts', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/admin/tables')
      .set(admin)
      .expect(200);
    const users = response.body.find(
      (table: { name: string }) => table.name === 'user',
    );
    expect(users).toMatchObject({ name: 'user', rowCount: 8 });
    expect(users.columns).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'email', notNull: true }),
        expect.objectContaining({ name: 'role', notNull: false }),
      ]),
    );
    expect(
      response.body.some((table: { name: string }) =>
        table.name.startsWith('sqlite_'),
      ),
    ).toBe(false);
  });

  it('does not list Better Auth session tables', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/admin/tables')
      .set(admin)
      .expect(200);
    const names = (response.body as { name: string }[]).map(
      (table) => table.name,
    );
    expect(names).not.toEqual(
      expect.arrayContaining([
        'account',
        'session',
        'verification',
        'organization',
        'apikey',
        'jwks',
      ]),
    );
  });

  it('rejects unknown table names', async () => {
    await request(app.getHttpServer())
      .get('/api/admin/tables/missing')
      .set(admin)
      .expect(404);
  });
});
