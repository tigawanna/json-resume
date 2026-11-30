# Nest auth, waitlist, credits, and sync

Status: `apps/nest` is the product/auth backend. Better Auth cookies remain the
default runtime; `AUTH_PROVIDER=firebase` now selects direct Firebase bearer
verification, identity mapping, premium claims, and credit guards. Gateway
forwarded-identity verification and production cutover remain pending on
`feat/firebase-auth-gcp`. The cross-repo plan is
`docs/firebase-auth-gcp-migration.md`.

## Boundaries

| Owns                                              | Location                                     |
| ------------------------------------------------- | -------------------------------------------- |
| Tables, relations, SQL migrations                 | `packages/db`                                |
| Credit amounts and `requireWaitlist`              | `packages/isomorphic` `CREDIT_POLICY`        |
| Client `AuthService` and provider adapters        | `apps/web/src/services/auth/`                |
| HTTP, token verification, guards, sync, AI, admin | `apps/nest`                                  |
| Firebase identity mapping and claim outbox        | `packages/db` + `apps/nest`                  |
| Edge JWT validation and Cloud Run ingress         | API Gateway + `apps/gcp`                     |
| Scheduled event-log compaction                    | Cloud Run Job; manual action remains in Nest |

`apps/nest` does not run Drizzle Kit. Generate/apply SQL from `packages/db`
(`db:generate:postgres` / `db:migrate:postgres`). Runtime uses
`drizzle-orm/node-postgres`, `POSTGRES_URL`, and `POSTGRES_POOL_MAX`; E2E uses PGBoxDB.

## Authentication: current Better Auth runtime

`AuthModule.forRootAsync` builds Better Auth with the Postgres Drizzle adapter,
email/password, optional GitHub, and the admin, organization, multi-session,
API-key, and ES256 JWT plugins. It mounts `/api/auth/*`; the library guard is
disabled and `AppAuthGuard` is the global `APP_GUARD`.

Current guard order: attach session user → allow `@Public()` with optional user →
401 → ban 403 → `@Roles` from the DB/session role.

`GET /api/me` returns normalized identity fields. `GET /api/viewer` currently
returns the Better Auth `{ user, session }` payload. `GET /api/admin/session` is
only a role probe. Cross-site production cookies use `sameSite: none` and
`secure: true`. Sync currently sends a cookie plus a Better Auth JWT, but Nest
still authorizes the cookie.

Better Auth remains available for rollback until Firebase parity is proven.
Do not extend its public controller or add another cookie-auth product surface.

## Authentication: target Firebase runtime

```text
Browser → Firebase Auth → API Gateway → Cloud Run/NestJS → Postgres
                           JWT check       IAM + verifier
```

- The browser sends a Firebase ID token as `Authorization: Bearer`.
- API Gateway validates signature, issuer, audience, and expiry before Cloud Run.
  It does **not** authorize arbitrary custom claims.
- Only the gateway service account may invoke Cloud Run; remove `allUsers`.
  Gateway backend auth replaces `Authorization` with a Google identity token and
  forwards the client token as `X-Forwarded-Authorization`. Local/direct requests
  use `Authorization`. Never trust client-supplied identity headers.
- Nest verifies the original Firebase token with `verifyIdToken`. Use
  `checkRevoked` only on sensitive routes because it adds a Firebase Auth call.
- Map `(provider, subject)` to the existing application `user.id` through Drizzle.
  Preserve current IDs; never assume Firebase UID equals the DB ID or auto-link
  accounts by email alone.
- Load identity, user, ban, role, and entitlement state in one joined SQL
  statement where needed. Keep agentic API keys distinct from Firebase bearer
  tokens and enforce mapped-user existence/bans.

Target guard order: test/dev bypass → token verification → identity mapping →
optional auth for `@Public()` → 401 → ban 403 → role/entitlement checks.

`GET /api/viewer` should become provider-neutral and must never expose tokens.
Better Auth device-session metadata has no direct Firebase equivalent; hide it
or add an application session registry. Account deletion needs a Nest endpoint
that coordinates DB deletion with Firebase deletion idempotently.

## Custom claims and entitlement lifecycle

Postgres remains authoritative for profiles, credits, waitlist, purchases, roles,
and bans. Firebase claims are a derived authorization projection only.

- Use the versioned contract `{ entitlements, premium, waitlist,
  creditsAvailable, claimVersion, appRole }`. `premium` is null for free users or
  `{ source, tier }` for active premium; `creditsAvailable` is only a boolean UX
  hint. See the cross-repo plan for the full v1 example.
- Keep premium, waitlist access, admin role, and consumable credits separate.
  Exact balances and reset dates never enter JWT claims.
- Set claims only from trusted Nest code or a job using the Firebase Admin SDK;
  Cloud Functions are not required. Cloud Run uses ADC and Secret Manager.
- Merge existing claims before `setCustomUserClaims`, which replaces the whole
  object. Keep the payload below 1,000 bytes.
- Record desired claim changes transactionally in `auth_claim_outbox`, deliver
  them idempotently, and retry through the Firebase-mode worker. Full drift
  reconciliation and admin mutation coverage remain follow-up work.
- After upgrade/downgrade/role changes, the client calls `getIdToken(true)`.
  Existing tokens may retain old claims until natural expiry. Use revocation
  checks where immediate denial is required.

API Gateway rejects absent/invalid/expired/wrong-project tokens before Cloud Run.
A valid non-premium token can still start Nest, so entitlement guards must run
before costly work. Nest and database caps remain necessary cost controls.

## OpenAPI and edge policy

- Document Firebase HTTP bearer auth. At cutover, remove Better Auth cookie
  schemes and `/api/auth/*` operations from the product contract.
- Generate gateway routes from Nest OpenAPI, then add explicit route metadata for
  AI/agentic endpoints that are excluded or authenticate internally.
- Never infer public gateway policy from `@Public()` alone. Health, public résumé
  read, waitlist join, docs, and preflight need explicit method-level policy.
- Allow `Authorization` and later `X-Firebase-AppCheck` in Nest/gateway CORS.
  Preflight stays public. Add bearer headers to AI SSE requests.
- Anonymous SSR HTML/state must contain no protected identity. Browser-held
  Firebase tokens are not automatically available to SSR fetchers.

The app uses `NodeAdapter`; Better Auth raw-body handling is transitional.
Validation, serialization, and Scalar live in `src/bootstrap/configure-app.ts`.

## Test-only identities

`MOCK_AUTH=false` in production. E2E may set it to `true`; `x-mock-user` loads a
DB row and never accepts a role from the header. Personas cover member,
waitlisted, admin, banned, no-role, and multi-role cases.

Outside production, `ADMIN_BYPASS_SECRET` plus `x-admin` attaches a synthetic
admin. Production env validation rejects the secret. Firebase tests should use
fake verifiers/principals or the Auth Emulator, not live credentials.

## Rate limiting and cost controls

`RateLimitModule` registers `ThrottlerGuard` after authentication. Counters use
`user:<id>` or `ip:<req.ip>` and return 429 with `Retry-After`.
`DbThrottlerStorage` shares counters through `rate_limit_counter`; apply its
migration before boot. Default `HTTP_RATE_LIMIT` is 100/minute; waitlist is 5/minute.

Gateway quotas are per consumer project/API key, not Firebase UID. Do not embed
a privileged browser API key as a quota solution. Edge JWT validation reduces
anonymous spam; Nest throttling, bounded Cloud Run instances/concurrency, DB
pool caps, and budget alerts remain required. Alerts are not hard spend caps.

## Waitlist

`POST /api/waitlist` is public and always returns `{ joined: true }`, including
duplicates and honeypot submissions, to avoid enumeration.

- Trim/lowercase email; require consent and a valid source.
- Optional authenticated identity may link a matching, non-banned user.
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
authenticated, unbanned user with an active SQL premium entitlement. Free users
receive 403 `PREMIUM_REQUIRED` before wallet allocation. Eligible reads lazily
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

All three routes require authentication and reject banned users. Firebase mode
uses bearer tokens and an identity-keyed token cache; cookie-only sync is not a
fallback. Weekly compaction is a Cloud Run Job, not a public HTTP route.

## Tests

Current auth conditions, real Better Auth cookie flows, CSRF, waitlist/credits,
sync ownership, and health suites remain during transition. Add:

- malformed/expired/wrong-audience/revoked/disabled tokens and forged headers;
- identity mapping, cross-user access, ban, role, and entitlement tests;
- claim upgrade/downgrade/outbox retry/reconciliation tests;
- gateway allowlist/direct-`run.app`/invalid-token-before-Cloud-Run tests;
- provider-neutral viewer/account-deletion and cache-isolation tests.

## Production bootstrap

- `/health` and `/ready` are root, public, unthrottled probes; `/ready` returns
  503 during shutdown. Apply migrations before deploying; the app does not migrate.
- `main.ts` handles SIGTERM/SIGINT, closes the pool, and uses load-balancer-safe
  keep-alive/header timeouts. Observe activates only with its production keys.
- Reuse the Nest image for Cloud Run service and compaction job. Give runtime,
  gateway, scheduler, and compaction separate least-privilege service accounts.
- Start compaction at one task, zero retries, bounded resources, and dry-run mode.

## Migration follow-ups

- Define GitHub OAuth access-token storage; Firebase sign-in does not populate
  Better Auth's `account.accessToken` row.
- Clear both web QueryClient instances and identity-scoped local state on account changes.
- Remove Better Auth routes/dependencies only after parity, backfill, and reconciliation.
