import type { INestApplication } from '@nestjs/common';
import {
  authClaimOutbox,
  authIdentity,
  userEntitlement,
} from '@repo/db/postgres/schema/auth-access-schema';
import { user } from '@repo/db/postgres/schema/auth-schema';
import { creditWallet } from '@repo/db/postgres/schema/credits-schema';
import { desc, eq } from 'drizzle-orm';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { FirebaseAdminService } from '../../src/auth/firebase/firebase-admin.service.js';
import { GatewayIdentityService } from '../../src/auth/gateway/gateway-identity.service.js';
import type { DrizzleDB } from '../../src/database/database.module.js';
import { createTestApp } from '../support/create-test-app.js';
import { personas } from '../support/personas.js';

const identities = {
  free: {
    uid: 'firebase-free',
    email: 'firebase-free@example.com',
    name: 'Free',
  },
  waitlist: {
    uid: 'firebase-waitlist',
    email: 'firebase-waitlist@example.com',
    name: 'Waitlist',
  },
  existing: {
    uid: 'firebase-existing',
    email: personas.member.email,
    name: 'Existing',
  },
  pending: {
    uid: 'firebase-pending',
    email: 'firebase-pending@example.com',
    name: 'Pending',
  },
  gateway: {
    uid: 'firebase-gateway',
    email: 'gateway-user@example.com',
    name: 'Gateway User',
  },
};

describe('Firebase bearer auth and promotional premium', () => {
  let app: INestApplication<App>;
  let db: DrizzleDB;
  let closeDatabase: () => Promise<void>;
  const setCustomClaims = vi.fn(async () => undefined);

  beforeAll(async () => {
    const started = await createTestApp({
      mockAuth: false,
      override: (builder) =>
        builder
          .overrideProvider(FirebaseAdminService)
          .useValue({
            verifyIdToken: async ({ token }: { token: string }) => {
              if (token === 'free')
                return { ...identities.free, email_verified: true };
              if (token === 'waitlist')
                return { ...identities.waitlist, email_verified: true };
              if (token === 'existing')
                return { ...identities.existing, email_verified: true };
              if (token === 'pending')
                return { ...identities.pending, email_verified: false };
              if (token === 'pending-verified') {
                return { ...identities.pending, email_verified: true };
              }
              throw new Error('invalid token');
            },
            setCustomClaims,
          })
          .overrideProvider(GatewayIdentityService)
          .useValue({
            resolve: async ({
              authorization,
              userinfo,
            }: {
              authorization?: string;
              userinfo?: string;
            }) => {
              if (
                userinfo !== 'gateway-userinfo' ||
                authorization !== 'Bearer gateway-google'
              ) {
                return null;
              }
              return {
                uid: identities.gateway.uid,
                email: identities.gateway.email,
                displayName: identities.gateway.name,
                emailVerified: true,
              };
            },
          }),
    });
    app = started.app;
    db = started.db;
    closeDatabase = started.close;
  });

  afterAll(async () => {
    await app.close();
    await closeDatabase();
  });

  it('rejects missing and invalid bearer tokens', async () => {
    await request(app.getHttpServer()).get('/api/me').expect(401);
    await request(app.getHttpServer())
      .get('/api/me')
      .set('Authorization', 'Bearer invalid')
      .expect(401);
  });

  it('accepts gateway user info only with the expected backend identity', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/me')
      .set('Authorization', 'Bearer gateway-google')
      .set('X-Apigateway-Api-Userinfo', 'gateway-userinfo')
      .expect(200);
    expect(response.body.email).toBe(identities.gateway.email);

    await request(app.getHttpServer())
      .get('/api/me')
      .set('Authorization', 'Bearer invalid-google-token')
      .set('X-Apigateway-Api-Userinfo', 'gateway-userinfo')
      .expect(401);
  });

  it('does not trust gateway identity on public waitlist joins', async () => {
    await request(app.getHttpServer())
      .get('/api/me')
      .set('Authorization', 'Bearer gateway-google')
      .set('X-Apigateway-Api-Userinfo', 'gateway-userinfo')
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/waitlist')
      .set('Authorization', 'Bearer gateway-google')
      .set('X-Apigateway-Api-Userinfo', 'gateway-userinfo')
      .send({
        email: identities.gateway.email,
        consent: true,
        source: 'landing',
      })
      .expect(200)
      .expect({ joined: true });

    const [account] = await db
      .select()
      .from(user)
      .where(eq(user.email, identities.gateway.email));
    expect(account).toBeDefined();
    if (!account) throw new Error('Missing Gateway application user');
    const entitlements = await db
      .select()
      .from(userEntitlement)
      .where(eq(userEntitlement.userId, account.id));
    expect(entitlements).toEqual([]);
  });

  it('maps a new Firebase subject to a stable user and denies free credits', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/me')
      .set('Authorization', 'Bearer free')
      .expect(200);
    expect(response.body.email).toBe(identities.free.email);

    const [mapped] = await db
      .select()
      .from(authIdentity)
      .where(eq(authIdentity.subject, identities.free.uid));
    expect(mapped?.userId).toBe(response.body.id);

    await request(app.getHttpServer())
      .get('/api/credits')
      .set('Authorization', 'Bearer free')
      .expect(403);
  });

  it('grants waitlist premium, credits, and delivered claims in one flow', async () => {
    await request(app.getHttpServer())
      .post('/api/waitlist')
      .set('Authorization', 'Bearer waitlist')
      .send({
        email: identities.waitlist.email,
        name: identities.waitlist.name,
        consent: true,
        source: 'dashboard',
      })
      .expect(200)
      .expect({ joined: true });

    const [account] = await db
      .select()
      .from(user)
      .where(eq(user.email, identities.waitlist.email));
    expect(account).toBeDefined();
    if (!account) throw new Error('Missing Firebase application user');
    const [entitlement] = await db
      .select()
      .from(userEntitlement)
      .where(eq(userEntitlement.userId, account.id));
    expect(entitlement).toMatchObject({
      code: 'premium',
      source: 'waitlist',
      tier: 'pro',
      status: 'active',
    });
    const [wallet] = await db
      .select()
      .from(creditWallet)
      .where(eq(creditWallet.userId, account.id));
    expect(wallet?.monthlyBalance).toBeGreaterThan(0);
    const [delivery] = await db
      .select()
      .from(authClaimOutbox)
      .where(eq(authClaimOutbox.userId, account.id))
      .orderBy(desc(authClaimOutbox.version))
      .limit(1);
    expect(delivery).toMatchObject({ status: 'delivered' });
    expect(setCustomClaims).toHaveBeenLastCalledWith({
      uid: identities.waitlist.uid,
      claims: expect.objectContaining({
        entitlements: ['premium'],
        premium: { source: 'waitlist', tier: 'pro' },
        waitlist: true,
        creditsAvailable: true,
      }),
    });

    await request(app.getHttpServer())
      .get('/api/credits')
      .set('Authorization', 'Bearer waitlist')
      .expect(200);
  });

  it('copies emailVerified from a later verified ID token onto the mapped user', async () => {
    await request(app.getHttpServer())
      .get('/api/me')
      .set('Authorization', 'Bearer pending')
      .expect(200);

    const [created] = await db
      .select()
      .from(user)
      .where(eq(user.email, identities.pending.email));
    expect(created?.emailVerified).toBe(false);

    await request(app.getHttpServer())
      .get('/api/me')
      .set('Authorization', 'Bearer pending-verified')
      .expect(200);

    const [updated] = await db
      .select()
      .from(user)
      .where(eq(user.email, identities.pending.email));
    expect(updated?.emailVerified).toBe(true);
  });

  it('fails closed instead of auto-linking an existing email', async () => {
    await request(app.getHttpServer())
      .get('/api/me')
      .set('Authorization', 'Bearer existing')
      .expect(403)
      .expect((response) => {
        expect(response.body.code).toBe('IDENTITY_LINK_REQUIRED');
      });
  });
});
