> **ARCHIVED — DO NOT USE FOR CURRENT WORK.** Superseded by
> [`docs/firebase.md`](../firebase.md) and [`docs/deployment.md`](../deployment.md).
> Kept only for provenance. Do not follow this file for architecture, env vars, or deploy steps.

# Firebase Auth + Google Cloud migration

Status (2026-11-30): Firebase-only auth and the mock-tested GCP Pulumi topology
are implemented. No GCP deployment, scheduled job, or production cutover has been
performed; production deployment is not authorized.

## Decisions and constraints

- Better Auth is removed from web and Nest. Its dataset was development-only;
  there are no Better Auth users to import, link, or backfill. All accounts start
  fresh in Firebase and receive a stable application user ID on first use.
- The browser sends a Firebase ID token to Nest. Direct/local requests use
  `Authorization: Bearer <Firebase ID token>`.
- Behind API Gateway, `Authorization` is a Google-signed backend ID token and
  base64url `X-Apigateway-Api-Userinfo` holds gateway-validated Firebase claims.
  Nest verifies `GATEWAY_BACKEND_AUDIENCE` and `GATEWAY_SERVICE_ACCOUNT_EMAIL`
  before parsing user info; user info alone is never trusted. Public routes
  ignore forwarded identity and accept only directly verified Firebase tokens.
- API Gateway OpenAPI sets a fixed backend `jwtAudience`, defaulting to
  `https://ajr-nest`. It must match `GATEWAY_BACKEND_AUDIENCE`.
- Gateway validation covers Firebase signature, issuer, audience, and expiry. It
  does **not** authorize custom claims; premium, waitlist, ban, and admin checks
  stay in Nest. A valid free token can still start Cloud Run.
- Postgres remains authoritative for profiles, credits, waitlist, purchases,
  roles, and bans. Firebase custom claims are a derived authorization projection.
- External agentic API keys are disabled. Agentic procedures currently reject
  API-key callers until a post-Better-Auth key system is designed.
- Firebase web config is public. Admin credentials, database URLs, OAuth secrets,
  and Pulumi secrets are not; Cloud Run uses ADC and Secret Manager.

## Request paths

```text
Direct/local:
Browser → Firebase Auth → Nest (Firebase ID-token verification) → Postgres

Gateway:
Browser → Firebase Auth → API Gateway (Firebase JWT + public-route allowlist)
        → Cloud Run/NestJS (Google backend IAM + claim guards) → Postgres

Cloud Scheduler → Cloud Run Job (weekly compaction; configured to start paused)
```

Only the gateway service account receives `run.invoker` on Nest; never bind
`allUsers`. Gateway routes come from Nest OpenAPI with explicit public method
policy. Hosted AI and agentic routes are currently absent from that document and
from the Gateway.

## Client authentication

`apps/web/src/services/auth/` exposes `AuthService`; SDK wrappers live in
`apps/web/src/lib/firebase/`. The singleton is Firebase-only, with no switch or
fallback.

| Operation                                   | Contract                                                  |
| ------------------------------------------- | --------------------------------------------------------- |
| `getSnapshot` / `observe`                   | Stable loading/authenticated/unauthenticated state        |
| `signInWithPassword` / `signUpWithPassword` | Named inputs; normalized errors                           |
| `signInWithOAuth`                           | Provider plus sanitized relative return URL               |
| `signOut`                                   | Clear auth and invalidate client API/session state        |
| `getIdToken`                                | Fresh bearer token or `null`; never in snapshots/SSR HTML |
| `refreshClaims`                             | Force refresh after entitlement changes                   |

The Nest client omits cookies and gets a Firebase token per request. Sync uses an
identity-keyed cache with no fallback; SSR cannot automatically read browser tokens.

Remaining client parity work: coordinate Firebase/server account deletion;
define GitHub OAuth token exchange/storage (Firebase sign-in does not provide the
GitHub REST token); verify identity-scoped cache clearing; and add forced token
refresh/retry only for token-expiry failures where needed.

## Server identity and claims

- Direct requests use Firebase Admin `verifyIdToken`. Gateway requests verify the
  Google backend token/service-account email, then user-info audience, issuer,
  and expiry.
- Map `(firebase, uid)` to a stable application `user.id`; never assume the UID is
  the DB ID. New subjects create fresh users; email collisions fail closed with
  `IDENTITY_LINK_REQUIRED` rather than auto-linking.
- Load identity, ban, role, and entitlement state in one joined SQL statement
  where needed. Keep replacement agentic keys separate from Firebase tokens and
  enforce mapped-user existence, scopes, and bans.
- Use `checkRevoked` only where immediate denial justifies the extra Firebase
  request; revocation freshness remains a cutover decision.
- Keep premium, waitlist, admin role, and credits separate; balances/reset dates
  stay in SQL. Merge claims before `setCustomUserClaims`, stay below 1,000 bytes,
  deliver transactional outbox changes idempotently, reconcile drift, and refresh
  client tokens after entitlement changes.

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

Free users have `entitlements: []`, `premium: null`, and `creditsAvailable: false`.
`waitlist` stays separate from promotion. `creditsAvailable` is only a UX hint;
Nest checks SQL before paid work. Balances, ledger entries, reset dates, profile
data, and prices never enter the token.

Joining or claiming the waitlist grants active premium with `source: "waitlist"`
and `tier: "pro"`. Future paid purchases use `source: "purchase"` and the
purchased tier. Postgres entitlement rows and the wallet remain authoritative.

### Premium and credits request policy

| Session state             | `/api/credits*`             | Hosted AI                            | Web experience             |
| ------------------------- | --------------------------- | ------------------------------------ | -------------------------- |
| Loading or anonymous      | No client request           | 401 unless explicit local dev opt-in | Sign-in/loading state      |
| Authenticated, free       | No client request; Nest 403 | 403 `PREMIUM_REQUIRED`               | Profile waitlist CTA       |
| Waitlisted, claim pending | No client request           | 403 until SQL entitlement exists     | Activation pending         |
| Premium, credits positive | Allowed                     | Allowed                              | Live wallet/dashboard      |
| Premium, credits zero     | Allowed for dashboard       | 402 `INSUFFICIENT_CREDITS`           | Reset date + dashboard CTA |

AI requires premium and a positive wallet but does not debit per message under
current policy. Résumé creation remains the credit-spending action. Browser
gating is only an optimization; Nest and Postgres enforce the boundary.

Future payments use a Nest checkout redirect and verified idempotent webhook for
entitlement/ledger writes. Only then enqueue claims and call `getIdToken(true)`;
never grant premium from a browser callback alone.

## Cutover gates

### Local and emulator

- [x] Suites pass with fake verifiers/Auth Emulator, never live credentials.
- [x] Prove malformed/expired/wrong-audience/forged-header, banned/free/premium,
      admin, and cross-user behavior.
- [x] Run the Floci REST deploy script for the local Cloud Run smoke path. This
      does not replace a real staging deployment.

### Staging

- [ ] Supply real GCP/Firebase/Postgres inputs, immutable image digests, URLs,
      billing account, and Secret Manager values.
- [ ] Prove invalid Firebase tokens never reach Cloud Run, direct `run.app` is
      denied, only the gateway SA can invoke Nest, and forged user-info headers
      are rejected without a valid Google backend token.
- [ ] Verify backend audience/service-account configuration and explicit public
      routes, including health, waitlist join, public résumé read, docs, and
      preflight.
- [ ] Exercise fresh Firebase sign-up/sign-in, résumé create/edit, sync, waitlist,
      credits, and public résumé through Gateway; test AI/agentic separately until
      Gateway/SSE support exists.
- [ ] Prove claim changes, ban/revoke, outbox recovery, and cache isolation;
      complete admin controls required for production support.

### Production

- [ ] Obtain explicit deployment approval after staging proof and security review.
- [ ] Confirm the six required Nest production values are present and the Auth
      Emulator host is unset.
- [ ] Confirm budget alerts, instance/pool caps, logs, alert routing, and paused
      dry-run compaction. Alerts are not hard spend caps.
- [ ] Use forward fixes or a compatible Firebase-only image for recovery. There
      is no Better Auth runtime or provider rollback.

## Required Nest production environment

`FIREBASE_PROJECT_ID`, `GATEWAY_BACKEND_AUDIENCE`,
`GATEWAY_SERVICE_ACCOUNT_EMAIL`, `POSTGRES_URL`, `SERVER_URL`, and `FRONTEND_URL`
are required. `FIREBASE_AUTH_EMULATOR_HOST` is local-only. `BETTER_AUTH_*` values
and routes no longer exist. See
[Cloud Run staging](nestjs/cloud-run-staging.md) for the full runbook.

## Validation

```bash
pnpm exec intent list
pnpm lint
pnpm exec vp fmt <changed-paths> --check
pnpm check-types
pnpm --filter web test
pnpm --filter nest test
pnpm --filter @repo/experimental-gcp-pulumi test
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
