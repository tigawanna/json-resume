> **ARCHIVED — DO NOT USE FOR CURRENT WORK.** Superseded by
> [`docs/firebase.md`](../firebase.md) and [`docs/deployment.md`](../deployment.md).
> Kept only for provenance. Do not follow this file for architecture, env vars, or deploy steps.

# Firebase admin user-management plan

Status (2026-11-30): backlog for `feat/firebase-auth-gcp`; see
[the migration plan](../firebase-auth-gcp-migration.md). Firebase-only auth is
implemented; admin Firebase sync remains incomplete, and production deployment is
not authorized. Better Auth's dev-only dataset has no users to import, link, or
backfill. New Firebase subjects create fresh users; email collisions fail closed.

## Current status

| Workstream             | State       | Notes                                                                                      |
| ---------------------- | ----------- | ------------------------------------------------------------------------------------------ |
| Client auth port       | Implemented | Firebase-only flows; coordinated deletion and GitHub token storage remain                  |
| Nest Firebase verifier | Implemented | Direct bearer and Google gateway identity verification; revocation coverage is pending     |
| Admin user list        | Partial     | `AdminUsersService.findAll()` returns an unpaginated DB list with counts                   |
| Admin user detail      | Missing     | No combined profile/identity/claims/entitlements/wallet endpoint                           |
| Premium tiers/expiry   | Partial     | Entitlement table and waitlist `pro` grant exist; typed admin editor/expiry worker pending |
| Disable/ban/revoke     | Partial     | DB ban fields and guard exist; no Firebase sync/admin endpoints                            |
| Admin credit grants    | Mostly done | SQL grants/audit/UI exist; retry idempotency and concurrency hardening are missing         |
| Admin UI               | Partial     | Existing users table; no detail drawer, claim editor, or ban controls                      |
| GCP admin runtime      | Partial     | `infra/gcp` exists; no admin reconciliation job or deployed runtime                         |

## Core decisions

- Postgres owns profile, role, bans, entitlements, credits, and admin history.
  Firebase owns identity/disabled state and a compact custom-claim projection.
- Use the Nest facade over modular `firebase-admin/auth`, ADC, and least-privilege
  IAM; no service-account JSON in Git. Cloud Functions are not required.
- Never put balances/reset dates in claims. `creditsAvailable` is a UX hint; SQL
  remains authoritative. Expose typed controls, reject reserved keys, and stay
  below 1,000 bytes.
- Every mutation writes desired state and an outbox row in one transaction;
  delivery is idempotent and reconciled. Map `(firebase, uid)` to stable `user.id`;
  never assume UID equality.

## User listing and detail

Dashboard reads use cursor-paginated Postgres. Firebase `listUsers` has opaque
paging and no roles/wallets/bans; use it only for reconciliation. Raw table-browser
edits are not the product admin API.

Proposed endpoints:

- `GET /api/admin/users?cursor=&limit=&q=&status=` — DB-backed paginated list.
- `GET /api/admin/users/:userId` — profile, Firebase identity/status, desired vs
  delivered claims, entitlements, wallet summary, and recent admin actions.
- `GET /api/admin/users/:userId/claim-deliveries` — outbox status/retry history.

Responses never include tokens, passwords, OAuth secrets, or Admin credentials.
Unmapped Firebase identities are reconciliation exceptions, never email-linked.

## Typed entitlements and claims

Use `user_entitlement` rows with `userId`, `code`, `tier`, `status`, `startsAt`,
`expiresAt`, `source`, `grantedByUserId`, `revokedAt`, and timestamps. Support
multiple packages without conflating them with admin role or waitlist access.

Example compact claim projection:

```json
{
  "entitlements": ["premium"],
  "premium": { "source": "waitlist", "tier": "pro" },
  "waitlist": true,
  "creditsAvailable": true,
  "appRole": "admin",
  "claimVersion": 7
}
```

Free users project `entitlements: []`, `premium: null`, and
`creditsAvailable: false`. Waitlist membership remains separate from premium so
joining can show activation-pending state before SQL/Firebase delivery completes.

Rules:

- `setCustomUserClaims` replaces the object: fetch/merge existing claims first.
- Remove expired/revoked values; additive-only updates leave stale privileges.
- Reconciliation removes expired entitlements, repairs drift, and retries outbox
  delivery. Nest guards reject expired SQL entitlement before costly work.
- After admin changes, the client calls `getIdToken(true)` when connected;
  otherwise the next token issuance picks up the new claims.

Proposed mutation endpoint:

- `PATCH /api/admin/users/:userId/entitlements` with typed codes/tiers/expiry and
  a required reason. Return desired state plus delivery status, not a false
  claim that Firebase was updated synchronously.

## Disable, ban, and session revocation

Ban workflow:

1. In one DB transaction set `banned`, `banReason`, optional `banExpires`, and
   enqueue the auth projection.
2. Delivery calls `updateUser(uid, { disabled: true })`, then
   `revokeRefreshTokens(uid)`, then merges `banned: true` into custom claims.
3. Protected Nest routes use `verifyIdToken(token, true)` where immediate
   kickout is required. API Gateway alone does not check revocation.
4. Record actor, target, reason, before/after state, and outcome in admin audit.

Unban re-enables Firebase, clears ban claims, revokes old refresh tokens so
clients establish fresh sessions, and records the action.

Temporary bans do not need blocking functions. A scheduled job checks
`banExpires`, re-enables eligible users, clears ban state/claims, and audits the
change. If login-time auto-expiry is later required, add an optional
`beforeUserSignedIn` blocking function after an Identity Platform upgrade.

Proposed endpoints:

- `POST /api/admin/users/:userId/ban`
- `POST /api/admin/users/:userId/unban`
- `POST /api/admin/users/:userId/revoke-sessions`

## Credits integration

Reuse `AdminCreditsService.grant/adjust`, wallet ledger, idempotency keys, and
`AdminAuditService`. The existing `POST /api/admin/credits/:userId/grants`
endpoint remains the credit mutation surface.

After a successful grant/adjust:

- invalidate the user's wallet/ledger queries;
- enqueue a compact `creditsAvailable` claim projection after the wallet commit;
- never encode monthly/bonus balances or ledger data in the JWT;
- keep the SQL wallet authoritative for every spend and allocation decision.

Before cutover, require caller idempotency keys, lock wallet rows `FOR UPDATE`,
move the ban check into the transaction, and add the actor foreign key.

## Firebase Admin facade and schema

Extend `apps/nest/src/auth/firebase/firebase-admin.service.ts` with narrow methods:
`getUser`, `listUsers`, `setCustomClaims`, `setDisabled`, and
`revokeRefreshTokens`. Keep SDK types behind the facade so tests use fakes.

Related code: `apps/nest/src/auth/identity/` (mapping), `auth/claims/`
(projection/outbox/reconciliation), `admin/users/*` (endpoints), and a future
`jobs/auth-admin-reconcile/`. Tables live in
`packages/db/src/postgres/schema/auth-access-schema.ts`; change them through
Drizzle, never by hand-editing migrations or generated auth schema.

## Security and operations

- All admin endpoints remain `@Roles({ roles: ['admin'] })`; use the DB role as
  authoritative and claims as a fast projection.
- Require reasons for ban, entitlement, role, and credit mutations. Add
  idempotency keys and per-admin rate limits.
- Never log ID tokens, custom claims containing sensitive data, or credentials.
- Keep DB transactions short; Firebase calls happen through the outbox worker.
- Alert on outbox backlog, repeated delivery failures, disabled-state drift,
  expired-entitlement backlog, and Firebase quota errors.

## Delivery phases

1. **Read-only admin:** paginated DB list and combined user detail.
2. **Entitlements:** typed DTOs, desired-state transaction, outbox status,
   reconciliation, expiry guard, and delivery status UI.
3. **Ban/revoke:** disable/unban/revoke endpoints, temporary-ban worker, audit.
4. **Credits + UI:** reuse grants, availability claim, detail drawer, claim
   editor, ban controls, and delivery/error states.
5. **Hardening:** revocation policy, drift repair, alerts, and staging proof.

## Acceptance tests

- Pagination remains stable under inserts; search/status filters are indexed.
- Firebase page tokens are used only for reconciliation, not dashboard paging.
- Claim updates merge existing values, stay below 1,000 bytes, reject reserved
  keys, and remove stale entitlements on downgrade/expiry.
- Outbox retries are idempotent; partial Firebase failures remain visible.
- Ban disables login, revokes refresh tokens, and protected APIs reject old ID
  tokens when revocation checking is enabled.
- Temporary bans automatically clear after expiry and produce audit events.
- Credit grants remain ledger-idempotent and never store balances in claims.
- Direct client attempts to set claims or disable users are impossible.

## Open decisions

- Initial promotional tier is `pro` with source `waitlist`; paid package codes
  and whether multiple packages stack remain open.
- Revocation freshness: all protected routes vs only sensitive/costly routes.
- Temporary-ban worker cadence and acceptable expiry delay.
- Whether an optional Identity Platform blocking function is ever justified.

## Sources

- [Firebase custom claims](https://firebase.google.com/docs/auth/admin/custom-claims)
- [Firebase Admin Auth reference](https://firebase.google.com/docs/reference/admin/node/firebase-admin.auth.baseauth)
- [Firebase token revocation](https://firebase.google.com/docs/reference/admin/node/firebase-admin.auth.baseauth#revokerefreshtokens)
- [Firebase blocking functions](https://firebase.google.com/docs/auth/extend-with-blocking-functions)
