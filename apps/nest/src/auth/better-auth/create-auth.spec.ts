import { createDrizzle } from '../../database/database.module.js';
import { createAuth } from './create-auth.js';

const { betterAuthMock } = vi.hoisted(() => ({
  betterAuthMock: vi.fn((options: unknown) => ({ options })),
}));

vi.mock('better-auth', () => ({ betterAuth: betterAuthMock }));

const env = {
  secret: 'a'.repeat(32),
  baseURL: 'https://api.example.com',
  trustedOrigins: ['https://app.example.com'],
  secureCookies: true,
};

describe('createAuth', () => {
  it('omits social providers when GitHub credentials are absent', async () => {
    const { db, pool } = createDrizzle({
      url: 'postgresql://example.com/resume',
      poolMax: 1,
    });
    try {
      const auth = createAuth({ db, env });
      expect(auth.options.socialProviders).toBeUndefined();
    } finally {
      await pool.end();
    }
  });

  it('configures GitHub only when both credentials are present', async () => {
    const { db, pool } = createDrizzle({
      url: 'postgresql://example.com/resume',
      poolMax: 1,
    });
    try {
      const auth = createAuth({
        db,
        env: {
          ...env,
          githubClientId: 'github-id',
          githubClientSecret: 'github-secret',
        },
      });
      expect(auth.options.socialProviders).toEqual({
        github: { clientId: 'github-id', clientSecret: 'github-secret' },
      });
    } finally {
      await pool.end();
    }
  });
});
