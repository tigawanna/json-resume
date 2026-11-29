import { ForbiddenException } from '@nestjs/common';
import { toOrigin } from '../../config/origins.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

type CsrfRequest = {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
};

/** Protect state-changing Nest handlers without blocking non-browser API clients. */
export function assertCsrfProtection({
  request,
  trustedOrigins,
}: {
  request: CsrfRequest;
  trustedOrigins: readonly string[];
}) {
  const method = (request.method ?? 'GET').toUpperCase();
  if (SAFE_METHODS.has(method)) return;

  const origin = headerValue({ headers: request.headers, name: 'origin' });
  const fetchSite = headerValue({
    headers: request.headers,
    name: 'sec-fetch-site',
  })?.toLowerCase();
  if (origin !== undefined) {
    if (!isTrustedOrigin({ origin, trustedOrigins })) throwCsrf();
    return;
  }
  // Fetch Metadata is browser-controlled. Its presence without Origin cannot be verified.
  if (fetchSite !== undefined) throwCsrf();
}

function isTrustedOrigin({
  origin,
  trustedOrigins,
}: {
  origin: string;
  trustedOrigins: readonly string[];
}) {
  const normalized = toOrigin({ value: origin.trim() });
  if (!normalized) return false;
  return trustedOrigins.some(
    (trusted) => toOrigin({ value: trusted }) === normalized,
  );
}

function headerValue({
  headers,
  name,
}: {
  headers: CsrfRequest['headers'];
  name: string;
}) {
  const value = headers[name];
  if (Array.isArray(value)) return value.join(', ');
  return value;
}

function throwCsrf(): never {
  throw new ForbiddenException('Cross-site request rejected');
}
