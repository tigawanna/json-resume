import type { RefinementCtx } from 'zod';
import { splitOrigins } from './origins.js';

const PUBLIC_URL_KEYS = [
  'SERVER_URL',
  'BETTER_AUTH_URL',
  'FRONTEND_URL',
  'GITHUB_API_BASE_URL',
] as const;

type UrlEnv = {
  POSTGRES_URL: string;
  SERVER_URL: string;
  BETTER_AUTH_URL: string;
  FRONTEND_URL: string;
  GITHUB_API_BASE_URL: string;
};

export function validateProductionUrls({
  env,
  ctx,
}: {
  env: UrlEnv;
  ctx: RefinementCtx;
}) {
  for (const key of PUBLIC_URL_KEYS) {
    validatePublicUrl({ key, value: env[key], ctx });
  }
  validateNoLoopback({ key: 'POSTGRES_URL', value: env.POSTGRES_URL, ctx });
}

export function validateTrustedOrigins({
  value,
  isProduction,
  ctx,
}: {
  value: string | undefined;
  isProduction: boolean;
  ctx: RefinementCtx;
}) {
  for (const entry of splitOrigins({ value })) {
    const origin = entry.trim();
    if (!origin) continue;
    if (origin.includes('*')) {
      addIssue({
        ctx,
        path: 'BETTER_AUTH_TRUSTED_ORIGINS',
        message: 'wildcard origins are not allowed',
      });
    }
    if (!isProduction) continue;
    const parsed = parseUrl({ value: origin });
    if (!parsed || parsed.protocol !== 'https:') {
      addIssue({
        ctx,
        path: 'BETTER_AUTH_TRUSTED_ORIGINS',
        message: 'must contain HTTPS origins in production',
      });
    }
    validateNoLoopback({
      key: 'BETTER_AUTH_TRUSTED_ORIGINS',
      value: origin,
      ctx,
    });
  }
}

function validatePublicUrl({
  key,
  value,
  ctx,
}: {
  key: (typeof PUBLIC_URL_KEYS)[number];
  value: string;
  ctx: RefinementCtx;
}) {
  const parsed = parseUrl({ value });
  if (!parsed || parsed.protocol !== 'https:') {
    addIssue({ ctx, path: key, message: 'must be an HTTPS URL in production' });
  }
  validateNoLoopback({ key, value, ctx });
}

function validateNoLoopback({
  key,
  value,
  ctx,
}: {
  key: string;
  value: string;
  ctx: RefinementCtx;
}) {
  const hostname = parseUrl({ value })?.hostname.toLowerCase();
  if (!hostname || !isLoopback({ hostname })) return;
  addIssue({ ctx, path: key, message: 'must not use localhost in production' });
}

function parseUrl({ value }: { value: string }) {
  try {
    return new URL(value);
  } catch {
    return undefined;
  }
}

function isLoopback({ hostname }: { hostname: string }) {
  return (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname === '[::1]' ||
    /^127(?:\.\d{1,3}){3}$/.test(hostname)
  );
}

function addIssue({
  ctx,
  path,
  message,
}: {
  ctx: RefinementCtx;
  path: string;
  message: string;
}) {
  ctx.addIssue({ code: 'custom', path: [path], message });
}
