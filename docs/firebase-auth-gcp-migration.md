# Firebase Auth + Google Cloud migration

Status: implementation plan for `feat/firebase-auth-gcp` (2026-11-29).
Scope: client auth portability, NestJS bearer auth, claims, and GCP infrastructure.
No production cutover or deployment until the required inputs are supplied.

## Decisions and constraints

- `apps/nest` is the product/auth backend; `apps/api` is legacy Hono. Keep Better
  Auth as the temporary default behind ports. Do not add product auth to Hono.
- The browser authenticates with Firebase and sends `Authorization: Bearer` to
  Nest. Product API requests stop using Better Auth cookies at Firebase cutover.
- Custom claims do **not** require Cloud Functions. Trusted NestJS code or a job
  sets them with the modular Firebase Admin SDK.
- API Gateway validates Firebase JWT signature, issuer, audience, and expiry
  before Cloud Run. Its documented security scheme does **not** authorize custom
  claims; premium/waitlist/admin checks stay in Nest. A valid free token can
  still start Cloud Run.
- Gateway quotas are per consumer project/API key, not Firebase UID. Do not embed
  a privileged browser API key as a quota solution.
- Cloud Armor requires the preview API Gateway load-balancer integration, and
  the gateway URL remains reachable. It is not an initial hard abuse boundary.
- Postgres remains authoritative for profiles, credits, waitlist, purchases, and
  bans. Claims are a derived authorization projection, never profile storage.
- Firebase web config is public. Admin credentials, DB URLs, OAuth secrets, and
  Pulumi secrets are not; Cloud Run uses ADC and Secret Manager.

## Target request path

```text
Browser → Firebase Auth → API Gateway (JWT + public-route allowlist)
        → Cloud Run/NestJS (IAM, token verification, claim guards) → Postgres
Cloud Scheduler → Cloud Run Job (weekly event-log compaction)
```

Only the gateway service account gets `run.invoker` on Nest; remove `allUsers`.
Gateway backend auth replaces `Authorization` with a Google identity token, so
Nest reads the client token from `X-Forwarded-Authorization` (or `Authorization`
locally). Never trust client-supplied identity headers. Generate gateway routes
from Nest OpenAPI instead of maintaining a second hand-written API surface.

## Client authentication service

Create `apps/web/src/services/auth/` with `AuthService`, `AuthSnapshot`, and
`AuthUser`; wrap the SDK in `apps/web/src/lib/firebase/`. Adapters live in
`services/auth/better-auth/` and `services/auth/firebase/`. Select one at startup
with `VITE_AUTH_PROVIDER`; never silently fall back to a weaker provider.

| Operation                                   | Contract                                                  |
| ------------------------------------------- | --------------------------------------------------------- |
| `getSnapshot` / `observe`                   | Stable loading/authenticated/unauthenticated state        |
| `signInWithPassword` / `signUpWithPassword` | Named inputs; normalized errors                           |
| `signInWithOAuth`                           | Provider plus sanitized relative return URL               |
| `signOut`                                   | Clear auth and invalidate client API/session state        |
| `getIdToken`                                | Fresh bearer token or `null`; never in snapshots/SSR HTML |
| `refreshClaims`                             | Force refresh after entitlement changes                   |

The API client gets a token per call and retries once after forced refresh only
for token-expiry failures. Configure CORS for `Authorization` and App Check.
Audit SSR loaders, GitHub access tokens, organizations, multi-session, API keys,
and admin features before removing Better Auth. GitHub email is not trusted
account-linking proof; never auto-link existing users by email alone.

Parity requirements:

- Add `deleteAccount`; Better Auth multi-session/device metadata has no direct
  Firebase equivalent, so feature-gate it or design an application session registry.
- Replace the identity-unsafe global sync-token cache and fail closed in bearer
  mode. Today sync sends a Better Auth JWT, but Nest still authorizes the cookie;
  never let the gateway accept that JWT before server verification exists.
- Define GitHub OAuth access-token storage/exchange; Firebase sign-in does not
  populate Better Auth's `account.accessToken` row.
- Clear both web QueryClient instances and all identity-scoped caches/local sync
  state on account changes. Add `Authorization` to AI SSE CORS.

## Firebase Auth setup

Console toggles, emulator commands, environment values and verified emulator
behavior live in [Firebase Auth setup (web)](web/firebase-auth-setup.md). Keep
that runbook authoritative for configuration; this document owns migration
sequencing only. A `firebase deploy --only auth` attempt fails with "Failed to
authenticate" until the CLI is logged in, and that command cannot target the
emulator at all. Static web hosting (required rewrite rules and emulator deploy
behavior) is in [Firebase Hosting (web)](web/firebase-hosting.md); it is separate
from this auth migration.

Nest on `localhost:5040` remains required for `/api/credits`; it is unrelated to
Firebase session switching and is untouched by this configuration pass.

## Server identity and claims

- Verify the original ID token with `verifyIdToken`. Use `checkRevoked` only on
  sensitive routes because it adds a Firebase Auth request.
- Load identity, stable user, ban, and authoritative role/entitlement state in
  one joined SQL statement where needed; do not add a query per relationship.
- Keep agentic API keys distinct from Firebase bearer tokens (prefer `x-api-key`)
  and enforce mapped-user existence/bans. Never infer public gateway policy from
  `@Public()` alone: AI/agentic handlers authenticate internally, and test-user
  routes are non-production only.
- Map `(provider, subject)` to the application user through Drizzle. Preserve
  existing user IDs where possible; do not assume Firebase UID equals DB ID.
- Use the versioned access projection below. Keep premium, waitlist, admin role,
  and consumable credits separate; exact balances and reset dates stay in SQL.
- Merge existing claims before `setCustomUserClaims` (it replaces the object),
  stay below 1,000 bytes, record pending changes transactionally, retry
  idempotently, and reconcile DB entitlements with Firebase on a schedule.
- After upgrade/downgrade, call `getIdToken(true)`. Firebase includes current
  claims in newly issued tokens; the client never appends them. Document the
  up-to-one-hour staleness window and revocation behavior.

- Disable Better Auth's public mount only after Firebase parity; retain modules
  for rollback during the migration window.

### Premium access claim contract v1

```json
{
  "entitlements": ["premium"],
  "premium": { "source": "waitlist", "tier": "pro" },
  "waitlist": true,
  "creditsAvailable": true,
  "claimVersion": 1,
  "appRole": null
}
```

Free users have `entitlements: []`, `premium: null`, and
`creditsAvailable: false`. `waitlist` remains separate so the profile can show
membership before a promotion is active. `creditsAvailable` is a display/gating
hint only: Nest always checks the SQL wallet before accepting paid work. Do not
add monthly/bonus balances, ledger entries, reset dates, profile data, or prices
to the token.

Joining or claiming the waitlist grants an active `premium` entitlement with
`source: "waitlist"` and `tier: "pro"`. Future paid purchases use
`source: "purchase"` and the purchased tier. Postgres entitlement rows and the
wallet remain authoritative; Firebase receives the compact projection through
the transactional claim outbox.

### Premium and credits request policy

| Session state             | `/api/credits*`             | Hosted AI                            | Web experience             |
| ------------------------- | --------------------------- | ------------------------------------ | -------------------------- |
| Loading or anonymous      | No client request           | 401 unless explicit local dev opt-in | Sign-in/loading state      |
| Authenticated, free       | No client request; Nest 403 | 403 `PREMIUM_REQUIRED`               | Profile waitlist CTA       |
| Waitlisted, claim pending | No client request           | 403 until SQL entitlement exists     | Activation pending         |
| Premium, credits positive | Allowed                     | Allowed                              | Live wallet/dashboard      |
| Premium, credits zero     | Allowed for dashboard       | 402 `INSUFFICIENT_CREDITS`           | Reset date + dashboard CTA |

AI requires premium and a positive wallet but does not debit per message under
the current policy. Résumé creation remains the credit-spending action. The
browser gate is only an optimization; Nest and Postgres enforce the boundary.

Future payment flow: the credits dashboard will call a Nest checkout/session
endpoint, redirect to the payment provider, and rely on a verified webhook to
write the purchase entitlement and credit ledger idempotently. Only then does
the server enqueue refreshed claims and the client call `getIdToken(true)`.
Never mark a user premium from a browser success callback alone.

## Implementation phases

### 0. Housekeeping and inventory

- [x] Create the feature branch and preserve existing worktree changes.
- [x] Quarantine stale Markdown with non-authoritative headers; fix active links.
- [ ] Inventory auth calls, Better Auth features, public/SSR/SSE routes, and IDs.

### 1. Client auth service

- [x] Add `AuthService` and the Firebase-only adapter with fake-based contract tests.
- [ ] Move remaining device-session/GitHub/settings calls behind `AuthService`;
      sign-in/up/logout/sync/waitlist and auth-route gating are done.
- [x] Read public Firebase config and emulator settings from validated web env.
- [ ] Decide whether a Better Auth browser adapter is still required for rollback;
      do not silently fall back to a weaker provider.

### 2. NestJS Firebase authentication

- [x] Add Firebase Admin verifier, stable identity mapping, premium guard, and
      provider-neutral principal; preserve `@Public()` and test bypasses.
- [x] Select server provider independently; mismatches fail closed with 401.
- [ ] Verify Gateway-forwarded identity before trusting
      `X-Forwarded-Authorization`; direct local bearer auth is implemented.
- [ ] Test malformed/expired/wrong-audience/revoked/banned/free/premium/admin
      and cross-user cases without live Firebase. Fake-token mapping and
      free/premium HTTP tests exist; full verifier/revocation coverage remains.

### 3. Claims and account migration

Admin listing/detail, entitlements, bans, and credit grants are planned in
`docs/nestjs/firebase-admin-user-management-plan.md`.

- [x] Add Drizzle identity mapping, entitlement rows, and a versioned
      transactional claim outbox with retry worker.
- [x] Grant waitlist promotional premium and project compact claims; force
      refresh after join/claim and test the fake-Firebase HTTP flow.
- [ ] Add explicit existing-user linking/backfill; never auto-link by email.
- [ ] Set/remove claims after admin role/ban/entitlement transitions and test
      downgrade, revocation, expiry, and full drift reconciliation.
- [ ] Choose provider re-link, temporary custom-token bridge, or password
      import/reset for existing users; never bulk-import blindly.

### 4. GCP Pulumi package

- [x] Add `apps/gcp` with API, gateway, scheduler/job, IAM, secrets, registry,
      and budget modules; mark AWS legacy only. Ordinary builds typecheck/test with
      Pulumi mocks; never run preview/up from Turbo. Exclude `apps/gcp` from images.
- [x] Reuse the Nest image for service/job. Use one region, `min=0`, bounded
      instances/concurrency/pools, and no compaction retries; dry-run before weekly.
- [ ] Generate gateway OpenAPI with Firebase issuer/JWKS/audience, method-level
      security, public exceptions, backend IAM, CORS, timeouts, and size limits.
      `apps/gcp` imports/augments Nest OpenAPI and starts with explicit public
      method policy. AI is absent from Swagger and `@Public()` is not gateway
      policy: add explicit route metadata and verify SSE. Add App Check verification
      later in Nest.

### 5. Staged cutover and rollback

- [ ] Test emulator/local, then staging with supplied credentials.
- [ ] Prove invalid tokens never reach Cloud Run, direct `run.app` is denied,
      public routes work, and free tokens fail before costly entitlement work.
- [ ] Canary the client flag; monitor 401/403/429/cold starts/DB connections.
- [ ] Remove obsolete Better Auth routes/dependencies only after parity and
      successful reconciliation/backfill.

## Acceptance gates

- Anonymous SSR HTML/state contains no protected data; APIs enforce auth
  independently of route guards.
- Gateway rejects absent/invalid/expired/wrong-project tokens before Cloud Run.
- Nest rejects forged headers, wrong-provider tokens, cross-user access, missing
  entitlements, and banned/revoked users according to the agreed SLA.
- Upgrade/downgrade/ban flows refresh claims and recover from partial failures.
- Public health, waitlist join, and public résumé routes retain explicit policy.
- Budget alerts, instance/pool caps, and logs exist; alerts are not hard caps.

## Inputs required before staging

- Firebase project ID/web config, provider toggles and OAuth callbacks (see
  [Firebase Auth setup (web)](web/firebase-auth-setup.md)).
- GCP project, region, domain, and deployment service account/ADC setup.
- Secret Manager names and least-privilege runtime/gateway/scheduler accounts.
- Existing-user migration choice and entitlement/revocation freshness policy.
- Cloud Run instance/concurrency, DB pool, and monthly budget limits.

## Validation

```bash
pnpm exec intent list
pnpm lint
pnpm exec vp fmt <changed-paths> --check
pnpm check-types
pnpm --filter web test
pnpm --filter nest test
pnpm --filter web build
pnpm --filter nest build
```

Run targeted E2E on PGBoxDB after auth changes. Never run Pulumi deploy, Scheduler
execution, or production migrations during ordinary validation.

## Sources

- [Firebase custom claims](https://firebase.google.com/docs/auth/admin/custom-claims)
- [Firebase ID-token verification](https://firebase.google.com/docs/auth/admin/verify-id-tokens)
- [API Gateway Firebase auth](https://docs.cloud.google.com/api-gateway/docs/authenticating-users-firebase)
- [API Gateway backend security](https://docs.cloud.google.com/api-gateway/docs/securing-backend-services)
- [API Gateway quotas](https://docs.cloud.google.com/api-gateway/docs/quotas-overview)
- [API Gateway load balancing preview](https://docs.cloud.google.com/api-gateway/docs/gateway-load-balancing)
