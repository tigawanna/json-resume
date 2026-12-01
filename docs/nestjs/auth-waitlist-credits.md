# Nest auth, waitlist, credits, and sync

Status: `apps/nest` is Firebase-only; Better Auth, cookies, provider switching,
and auth rollback are gone. Direct bearer and gateway identity verification are
implemented. Staging/production remain gated; see
[Firebase](../firebase.md).

## Boundaries

| Owns                                              | Location                                        |
| ------------------------------------------------- | ----------------------------------------------- |
| Tables, relations, SQL migrations                 | `packages/db`                                   |
| Credit amounts and `requireWaitlist`              | `packages/isomorphic` `CREDIT_POLICY`           |
| Client `AuthService` and Firebase SDK wrapper     | `apps/web/src/services/auth/` + `lib/firebase/` |
| HTTP, token verification, guards, sync, AI, admin | `apps/nest`                                     |
| Firebase identity mapping and claim outbox        | `packages/db` + `apps/nest`                     |
| Edge JWT validation and Cloud Run ingress         | API Gateway + `apps/gcp`                        |
| Scheduled event-log compaction                    | Cloud Run Job; manual action remains in Nest    |

`apps/nest` does not run Drizzle Kit; generate/apply SQL from `packages/db`.
Runtime uses `drizzle-orm/node-postgres`, `POSTGRES_URL`, and `POSTGRES_POOL_MAX`;
E2E uses PGBoxDB.

## Authentication

```text
Direct: Browser → Firebase Auth → Nest (Firebase ID token) → Postgres
Gateway: Browser → Firebase Auth → API Gateway → Cloud Run/NestJS → Postgres
                              JWT check     Google IAM + claim guards
```

- Direct/local requests send `Authorization: Bearer <Firebase ID token>`; Nest
  verifies the token with Firebase Admin.
- Behind API Gateway, `Authorization` contains a Google-signed backend ID token.
  Nest verifies its `GATEWAY_BACKEND_AUDIENCE` and
  `GATEWAY_SERVICE_ACCOUNT_EMAIL`, including verified service-account email,
  before parsing base64url `X-Apigateway-Api-Userinfo`.
- User info contains gateway-validated Firebase claims. Nest checks project
  audience, issuer, and expiry; user info without a valid Google backend token is
  rejected. `X-Forwarded-Authorization` is not used.
- `@Public()` routes never trust Gateway-forwarded identity. They may attach only
  a directly verified Firebase bearer token, preventing client-supplied user-info
  headers from becoming authority on anonymous operations.
- Only the gateway service account may invoke Cloud Run; never bind `allUsers`.
  Gateway validation does not authorize custom claims.
- New Firebase subjects create fresh users; there are no Better Auth users to
  migrate. Map `(firebase, uid)` to stable `user.id`; never assume UID equality or
  auto-link by email.
- Load identity/user/ban/role/entitlement state in one joined SQL statement where
  needed. External agentic API keys are disabled and rejected pending a new key
  system.

Guard order: CSRF/origin check → test/dev bypass → token/gateway verification →
identity mapping → optional auth for `@Public()` → 401 → ban 403 → role and
entitlement checks.

`GET /api/me` returns normalized identity; `/api/viewer` returns provider-neutral
`{ user }` without tokens/session metadata; `/api/admin/session` is a role probe.
Account deletion still needs idempotent Firebase/server coordination in Nest.

## Custom claims and entitlement lifecycle

Postgres remains authoritative for profiles, credits, waitlist, purchases, roles,
and bans. Firebase claims are a derived authorization projection only.

- Use the versioned contract `{ entitlements, premium, waitlist,
  creditsAvailable, claimVersion, appRole }`. `premium` is null for free users or
  `{ source, tier }` for active premium; `creditsAvailable` is only a boolean UX
  hint. See the migration plan for the full v1 example.
- Keep premium, waitlist access, admin role, and consumable credits separate.
  Exact balances and reset dates never enter JWT claims.
- Set claims only from trusted Nest code or a job using the Firebase Admin SDK.
  Cloud Functions are not required. Cloud Run uses ADC and Secret Manager.
- Merge existing claims before `setCustomUserClaims`, which replaces the whole
  object. Keep the payload below 1,000 bytes.
- Record desired changes transactionally in `auth_claim_outbox`; deliver and
  retry idempotently. Drift reconciliation/admin mutation coverage remain.
- After upgrade/downgrade/role changes, the client calls `getIdToken(true)`.
  Existing tokens may retain old claims until natural expiry. Use revocation
  checks where immediate denial is required.

A valid non-premium gateway token can still start Nest, so entitlement guards
must run before costly work. Nest throttling and database caps remain necessary.

## OpenAPI and edge policy

- Nest documents Firebase HTTP bearer auth; Better Auth cookie schemes and
  `/api/auth/*` operations are gone.
- Gateway routes come from Nest OpenAPI plus explicit public method policy.
  Health, public résumé read, waitlist join, docs, and preflight are public;
  `@Public()` alone is not gateway policy.
- The Gateway OpenAPI backend `jwtAudience` defaults to `https://ajr-nest` and
  must match `GATEWAY_BACKEND_AUDIENCE`.
- Hosted AI and agentic routes are excluded from the main Nest document and are
  not currently exposed by the Gateway. Add explicit route/SSE policy before
  exposing them.
- Allow `Authorization` and later `X-Firebase-AppCheck` in Nest/gateway CORS.
  Preflight stays public. Add bearer headers to AI SSE requests.
- Anonymous SSR HTML/state must contain no protected identity. Browser-held
  Firebase tokens are not automatically available to SSR fetchers.

The app uses `NodeAdapter`; validation, serialization, and Scalar live in
`src/bootstrap/configure-app.ts`.

## Test-only identities

`MOCK_AUTH=false` in production. E2E may set it to `true`; `x-mock-user` loads a
DB row and never accepts a role from the header. Personas cover member,
waitlisted, admin, banned, no-role, and multi-role cases.

Outside production, `ADMIN_BYPASS_SECRET` plus `x-admin` attaches a synthetic
admin. Production env validation rejects the secret. Firebase tests use fake
verifiers/principals or the Auth Emulator, not live credentials.

## Rate limiting and cost controls

`RateLimitModule` registers `ThrottlerGuard` after authentication. Counters use
`user:<id>` or `ip:<req.ip>` and return 429 with `Retry-After`.
`DbThrottlerStorage` shares counters through `rate_limit_counter`; apply its
migration before boot. Default `HTTP_RATE_LIMIT` is 100/minute; waitlist is 5/minute.

Gateway quotas are per consumer project/API key, not Firebase UID; never embed a
privileged browser key. Edge JWT checks reduce spam; Nest throttling, bounded
Cloud Run/DB pools, and budget alerts remain required. Alerts are not hard caps.

## Waitlist

`POST /api/waitlist` is public and always returns `{ joined: true }`, including
duplicates and honeypot submissions, to avoid enumeration.

- Trim/lowercase email; require consent and a valid source.
- Direct Firebase identity may link a matching, non-banned user during join.
  Gateway public joins stay anonymous. The web never auto-claims after login;
  `POST /api/waitlist/claim` is an explicit verified-email action from profile.
- `POST /api/waitlist/claim` requires an authenticated principal and never
  overwrites an existing `userId`.
- A verified signed-in join/claim grants promotional premium (`waitlist`, `pro`)
  and enqueues claims in the same DB transaction. Allocation then runs outside
  the transaction and refreshes the delivered `creditsAvailable` hint.
- Monthly allocation follows `CREDIT_POLICY`; banned users are ineligible.
  Joining after an earlier zero-allocation read grants the current period once
  without duplicating an existing monthly grant.

## Credits

`GET /api/credits`, `/api/credits/checks`, and `/api/credits/ledger` require an
authenticated, unbanned user with a verified email and an active SQL premium
entitlement. Unverified sessions receive 403 `EMAIL_UNVERIFIED`. Free users
receive 403 `PREMIUM_REQUIRED` before wallet allocation. The dashboard only
issues these requests when Firebase custom claims include `premium` and
`creditsAvailable`. API Gateway still only validates the Firebase JWT (issuer,
audience, signature); it does not inspect `email_verified` or custom claims. Eligible reads lazily
allocate the current `YYYY-MM` period: create the wallet, expire unused monthly
credits, then grant `CREDIT_POLICY.monthlyCredits`. Bonus balance is unchanged.
Ledger idempotency keys remain `monthly-grant:<userId>:<period>` and
`monthly-expiry:<userId>:<period>`.

`POST /api/credits/checks` allocates without spending;
`GET /api/credits/ledger` is offset-paginated. Résumé spend/overdraft remains in
projection and only charges when `CREDITS_ENABLED=true`. Keep the web
`VITE_CREDITS_ENABLED` flag synchronized. Credit balances never live in JWT claims.

Hosted AI requires premium and at least `CREDIT_POLICY.resumeCost` available
credits before orchestration. It does not debit per message. Zero-credit users
receive 402 `INSUFFICIENT_CREDITS`; free users receive 403
`PREMIUM_REQUIRED`. Wallet checks and all provider calls remain server-side.

## Managed sync

`POST /api/sync/events` stamps the stable application `userId` from the verified
principal, never the body. It scopes writes by owner, deduplicates `eventId`,
groups `txId` in transactions, retries failed projection up to three times, and
rejects reserved reset markers. Response: `{ confirmed, failed? }`.

`GET /api/sync/events?since=N` returns at most 200 rows or 3.5 MB for that user,
including cursor/hasMore/backendId. `POST /api/sync/compact` accepts a proposal
only when the log has not advanced past `baseSeq`; otherwise it is stale.

All three routes require authentication and reject banned users. Sync sends a
Firebase bearer token through an identity-keyed cache; cookie-only sync is not a
fallback. Weekly compaction is a Cloud Run Job, not a public HTTP route.

## Tests and production bootstrap

Cover malformed/expired/wrong-audience/revoked/disabled tokens, forged gateway
headers, identity mapping, cross-user access, bans/roles/entitlements, claim
changes, outbox recovery, cache isolation, waitlist/credits, and sync ownership.
Gateway tests prove invalid tokens never reach Cloud Run and direct `run.app` fails.

`/health` and `/ready` are root, public, unthrottled probes; `/ready` returns 503
during shutdown. Apply migrations before deploying; the app does not migrate.
`main.ts` handles SIGTERM/SIGINT, closes the pool, and uses load-balancer-safe
timeouts. Observe activates only with its production keys.

Reuse the Nest image for service and compaction job with separate least-privilege
accounts. Start compaction at one task, zero retries, bounded resources, and
dry-run mode. See [Deployment](../deployment.md) for required production env
and deployment gates.

## Remaining follow-ups

- Define GitHub OAuth token exchange/storage; Firebase sign-in does not provide
  the GitHub REST token expected today.
- Complete coordinated deletion, revocation policy, claim reconciliation, admin
  ban/entitlement controls, forced-refresh retries, and cache clearing.
