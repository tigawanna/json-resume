import { validateEnv } from './env.schema.js';

const required = {
  POSTGRES_URL: 'postgresql://example.com/resume',
  FIREBASE_PROJECT_ID: 'ajr-firebase',
  GITHUB_CLIENT_ID: 'id',
  GITHUB_CLIENT_SECRET: 'gh-secret',
};

const production = {
  NODE_ENV: 'production',
  POSTGRES_URL: 'postgresql://user:password@db.internal:5432/resume',
  FIREBASE_PROJECT_ID: 'ajr-firebase',
  GATEWAY_BACKEND_AUDIENCE: 'https://cravfted-nest',
  GATEWAY_SERVICE_ACCOUNT_EMAIL: 'gateway@example.com',
  SERVER_URL: 'https://api.example.com',
  FRONTEND_URL: 'https://app.example.com',
};

const publicUrlKeys = [
  'SERVER_URL',
  'FRONTEND_URL',
  'GITHUB_API_BASE_URL',
] as const;

describe('validateEnv', () => {
  it('accepts production without GitHub OAuth or Observe', () => {
    const env = validateEnv({ source: production });
    expect(env.SYNC_PROJECTION_ENABLED).toBe('false');
    expect(env.GITHUB_CLIENT_ID).toBeUndefined();
    expect(env.GITHUB_CLIENT_SECRET).toBeUndefined();
    expect(env.OBSERVE_APP_KEY).toBeUndefined();
    expect(env.OBSERVE_APP_SECRET).toBeUndefined();
  });

  it('requires a Firebase project ID', () => {
    expect(() =>
      validateEnv({ source: { POSTGRES_URL: required.POSTGRES_URL } }),
    ).toThrow(/FIREBASE_PROJECT_ID/);
  });

  it.each(publicUrlKeys)('requires HTTPS for %s in production', (key) => {
    expect(() =>
      validateEnv({ source: { ...production, [key]: 'http://example.com' } }),
    ).toThrow(new RegExp(key));
  });

  it.each([...publicUrlKeys, 'POSTGRES_URL'] as const)(
    'rejects localhost for %s in production',
    (key) => {
      const value =
        key === 'POSTGRES_URL'
          ? 'postgresql://user:password@localhost:5432/resume'
          : 'https://localhost';
      expect(() =>
        validateEnv({ source: { ...production, [key]: value } }),
      ).toThrow(new RegExp(key));
    },
  );

  it('requires gateway identity configuration in production', () => {
    expect(() =>
      validateEnv({
        source: { ...production, GATEWAY_BACKEND_AUDIENCE: undefined },
      }),
    ).toThrow(/GATEWAY_BACKEND_AUDIENCE/);
    expect(() =>
      validateEnv({
        source: { ...production, GATEWAY_SERVICE_ACCOUNT_EMAIL: undefined },
      }),
    ).toThrow(/GATEWAY_SERVICE_ACCOUNT_EMAIL/);
  });

  it('rejects the Firebase Auth Emulator in production', () => {
    expect(() =>
      validateEnv({
        source: {
          ...production,
          FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
        },
      }),
    ).toThrow(/FIREBASE_AUTH_EMULATOR_HOST/);
  });

  it('rejects anonymous hosted AI in production', () => {
    expect(() =>
      validateEnv({
        source: { ...production, HOSTED_AI_ALLOW_ANONYMOUS: 'true' },
      }),
    ).toThrow(/HOSTED_AI_ALLOW_ANONYMOUS/);
  });

  it('requires GitHub credentials as a pair', () => {
    expect(() =>
      validateEnv({ source: { ...required, GITHUB_CLIENT_SECRET: undefined } }),
    ).toThrow(/GITHUB_CLIENT_SECRET/);
    expect(() =>
      validateEnv({ source: { ...required, GITHUB_CLIENT_ID: undefined } }),
    ).toThrow(/GITHUB_CLIENT_ID/);
  });

  it('requires Observe credentials as a pair', () => {
    expect(() =>
      validateEnv({ source: { ...required, OBSERVE_APP_KEY: 'observe-key' } }),
    ).toThrow(/OBSERVE_APP_SECRET/);
    expect(() =>
      validateEnv({
        source: { ...required, OBSERVE_APP_SECRET: 'observe-secret' },
      }),
    ).toThrow(/OBSERVE_APP_KEY/);
  });

  it('treats blank optional credentials as absent', () => {
    const env = validateEnv({
      source: {
        ...required,
        GITHUB_CLIENT_ID: ' ',
        GITHUB_CLIENT_SECRET: '',
        OBSERVE_APP_KEY: '',
        OBSERVE_APP_SECRET: ' ',
      },
    });
    expect(env.GITHUB_CLIENT_ID).toBeUndefined();
    expect(env.GITHUB_CLIENT_SECRET).toBeUndefined();
    expect(env.OBSERVE_APP_KEY).toBeUndefined();
    expect(env.OBSERVE_APP_SECRET).toBeUndefined();
  });

  it('keeps local HTTP URLs available outside production', () => {
    const env = validateEnv({
      source: { ...required, HOSTED_AI_ALLOW_ANONYMOUS: 'true' },
    });
    expect(env.FRONTEND_URL).toBe('http://localhost:3040');
    expect(env.HOSTED_AI_ALLOW_ANONYMOUS).toBe('true');
  });

  it('derives trusted origins from the web and API origins', () => {
    const env = validateEnv({
      source: {
        ...required,
        FRONTEND_URL: 'https://app.example.com/path',
        SERVER_URL: 'https://api.example.com/path',
      },
    });
    expect(env.TRUSTED_ORIGINS).toEqual([
      'https://app.example.com',
      'https://api.example.com',
    ]);
  });

  it('rejects credits when projected read models are disabled', () => {
    expect(() =>
      validateEnv({ source: { ...production, CREDITS_ENABLED: 'true' } }),
    ).toThrow(/requires SYNC_PROJECTION_ENABLED=true/);
  });

  it('allows credits with compatibility projection explicitly enabled', () => {
    const env = validateEnv({
      source: {
        ...production,
        CREDITS_ENABLED: 'true',
        SYNC_PROJECTION_ENABLED: 'true',
      },
    });
    expect(env.CREDITS_ENABLED).toBe('true');
  });

  it('rejects ADMIN_BYPASS_SECRET in production', () => {
    expect(() =>
      validateEnv({
        source: { ...production, ADMIN_BYPASS_SECRET: 'postman-key' },
      }),
    ).toThrow(/ADMIN_BYPASS_SECRET/);
  });
});
