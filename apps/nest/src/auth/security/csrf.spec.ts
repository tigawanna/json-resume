import { assertCsrfProtection } from './csrf.js';

const trustedOrigins = ['https://app.example.com', 'https://api.example.com'];

function check({
  method = 'POST',
  headers = {},
}: {
  method?: string;
  headers?: Record<string, string | string[] | undefined>;
} = {}) {
  assertCsrfProtection({ request: { method, headers }, trustedOrigins });
}

describe('CSRF protection', () => {
  it.each(['GET', 'HEAD', 'OPTIONS'])('allows safe method %s', (method) => {
    expect(() =>
      check({
        method,
        headers: {
          origin: 'https://evil.example',
          'sec-fetch-site': 'cross-site',
        },
      }),
    ).not.toThrow();
  });

  it('allows a trusted Origin', () => {
    expect(() =>
      check({ headers: { origin: 'https://app.example.com' } }),
    ).not.toThrow();
  });

  it.each([
    'https://evil.example',
    'https://app.example.com.evil.example',
    'null',
    'not-a-url',
  ])('rejects untrusted Origin %s', (origin) => {
    expect(() => check({ headers: { origin } })).toThrow(
      /Cross-site request rejected/,
    );
  });

  it('allows non-browser clients without Origin or Fetch Metadata', () => {
    expect(() => check()).not.toThrow();
  });

  it('rejects ambiguous duplicate Origin headers', () => {
    expect(() =>
      check({
        headers: {
          origin: ['https://app.example.com', 'https://evil.example'],
        },
      }),
    ).toThrow(/Cross-site request rejected/);
  });

  it('rejects cross-site Fetch Metadata even without Origin', () => {
    expect(() =>
      check({ headers: { 'sec-fetch-site': 'cross-site' } }),
    ).toThrow(/Cross-site request rejected/);
  });

  it.each(['same-origin', 'same-site', 'none'])(
    'rejects unverifiable browser request with Fetch Metadata %s and no Origin',
    (site) => {
      expect(() => check({ headers: { 'sec-fetch-site': site } })).toThrow(
        /Cross-site request rejected/,
      );
    },
  );

  it.each(['same-site', 'cross-site'])(
    'allows a trusted Origin with %s Fetch Metadata',
    (site) => {
      expect(() =>
        check({
          headers: {
            origin: 'https://app.example.com',
            'sec-fetch-site': site,
          },
        }),
      ).not.toThrow();
    },
  );
});
