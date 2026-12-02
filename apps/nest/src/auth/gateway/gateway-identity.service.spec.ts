import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { describe, expect, it, vi } from 'vitest';
import { GatewayIdentityService } from './gateway-identity.service.js';

const verifyIdToken = vi.fn();
vi.mock('google-auth-library', () => ({
  OAuth2Client: class {
    verifyIdToken = verifyIdToken;
  },
}));

async function createService() {
  const moduleRef = await Test.createTestingModule({
    providers: [
      GatewayIdentityService,
      {
        provide: ConfigService,
        useValue: {
          get: (key: string) => {
            if (key === 'GATEWAY_BACKEND_AUDIENCE')
              return 'https://cravfted-nest';
            if (key === 'GATEWAY_SERVICE_ACCOUNT_EMAIL')
              return 'gateway@example.com';
            if (key === 'FIREBASE_PROJECT_ID') return 'firebase-project';
            return undefined;
          },
        },
      },
    ],
  }).compile();
  return moduleRef.get(GatewayIdentityService);
}

function userinfo(overrides: Record<string, unknown> = {}) {
  return Buffer.from(
    JSON.stringify({
      sub: 'firebase-user',
      email: 'person@example.com',
      name: 'Person',
      email_verified: true,
      aud: 'firebase-project',
      iss: 'https://securetoken.google.com/firebase-project',
      exp: Math.floor(Date.now() / 1000) + 3600,
      ...overrides,
    }),
  ).toString('base64url');
}

describe('GatewayIdentityService', () => {
  it('verifies the Google backend token before trusting gateway user info', async () => {
    verifyIdToken.mockResolvedValue({
      getPayload: () => ({
        email: 'gateway@example.com',
        email_verified: true,
      }),
    });
    const service = await createService();
    await expect(
      service.resolve({
        authorization: 'Bearer google-token',
        userinfo: userinfo(),
      }),
    ).resolves.toEqual({
      uid: 'firebase-user',
      email: 'person@example.com',
      displayName: 'Person',
      emailVerified: true,
    });
    expect(verifyIdToken).toHaveBeenCalledWith({
      idToken: 'google-token',
      audience: 'https://cravfted-nest',
    });
  });

  it('rejects a token issued to another service account', async () => {
    verifyIdToken.mockResolvedValue({
      getPayload: () => ({ email: 'other@example.com', email_verified: true }),
    });
    const service = await createService();
    await expect(
      service.resolve({
        authorization: 'Bearer google-token',
        userinfo: userinfo(),
      }),
    ).rejects.toThrow('Gateway identity is invalid');
  });

  it('rejects malformed, wrong-audience, and expired user info', async () => {
    verifyIdToken.mockResolvedValue({
      getPayload: () => ({
        email: 'gateway@example.com',
        email_verified: true,
      }),
    });
    const service = await createService();
    await expect(
      service.resolve({
        authorization: 'Bearer google-token',
        userinfo: 'not-json',
      }),
    ).rejects.toThrow('Gateway user info is invalid');
    await expect(
      service.resolve({
        authorization: 'Bearer google-token',
        userinfo: userinfo({ aud: 'other-project' }),
      }),
    ).rejects.toThrow('Gateway user audience is invalid');
    await expect(
      service.resolve({
        authorization: 'Bearer google-token',
        userinfo: userinfo({ exp: undefined }),
      }),
    ).rejects.toThrow('Gateway user info is invalid');
    await expect(
      service.resolve({
        authorization: 'Bearer google-token',
        userinfo: userinfo({ exp: Math.floor(Date.now() / 1000) - 1 }),
      }),
    ).rejects.toThrow('Gateway user token is expired');
  });
});
