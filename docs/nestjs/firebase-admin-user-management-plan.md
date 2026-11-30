# Firebase admin user-management plan

Status: design/backlog for `feat/firebase-auth-gcp` (2026-11-29).
Companion: `docs/firebase-auth-gcp-migration.md`. No admin Firebase implementation
or production deployment is authorized yet.

## Current status

| Workstream             | State       | Notes                                                                                                   |
| ---------------------- | ----------- | ------------------------------------------------------------------------------------------------------- |
| Client auth port       | Mostly done | Adapters/flows exist; forced claim refresh and remaining UI parity are incomplete                       |
| Nest Firebase verifier | Partial     | Direct bearer verification, identity mapping, and premium guard exist; Gateway trust/revocation pending |
| Admin user list        | Partial     | `AdminUsersService.findAll()` returns an unpaginated DB list with counts                                |
| Admin user detail      | Missing     | No combined profile/identity/claims/entitlements/wallet endpoint                                        |
| Premium tiers/expiry   | Partial     | Entitlement table and waitlist `pro` grant exist; typed admin editor/expiry worker pending              |
| Disable/ban/revoke     | Partial     | DB `banned`, `banReason`, `banExpires`, and guard exist; no Firebase sync/admin endpoints               |
| Admin credit grants    | Mostly done | SQL grants/audit/UI exist; retry idempotency and concurrency hardening are missing                      |
| Admin UI               | Partial     | Existing users table; no detail drawer, claim editor, or ban controls                                   |
| GCP admin runtime      | Missing     | No `apps/gcp`, Admin SDK credentials, or reconciliation job                                             |

## Core decisions

- Postgres is authoritative for profile, role, ban reason/expiry, entitlements,
  credits, and admin history. Firebase Auth owns identity/disabled state and
  stores a compact authorization projection in custom claims.
- Use a Nest-side Firebase Admin facade backed by modular `firebase-admin/auth`.
  Cloud Run uses ADC and least-privilege IAM; no service-account JSON in Git.
  Cloud Functions are not required; blocking functions are optional later.
- Do **not** put credit balances or reset dates in JWT claims. They change too
  often and would be stale. Project only `creditsAvailable: boolean` for fast
  UX/gating, never as the authoritative balance. The premium dashboard reads
  exact values from SQL.
- Expose typed entitlement controls, not arbitrary claim JSON. Validate an
  allowlist, reject reserved keys, and keep the final payload below 1,000 bytes.
- Treat claims as derived state. Every mutation writes desired state and an
  outbox row in one DB transaction; delivery is idempotent and reconciled.

## User listing and detail

Dashboard reads use cursor-paginated Postgres queries. Firebase `listUsers`
has opaque tokens, no stable search/order contract, and no application roles,
wallets, or ban metadata; use it only for reconciliation and drift detection.
Better Auth `/api/auth/admin/*` and raw table-browser user edits exist, but are
not the product admin API and must be retired after dedicated flows reach parity.

Proposed endpoints:

- `GET /api/admin/users?cursor=&limit=&q=&status=` — DB-backed paginated list.
- `GET /api/admin/users/:userId` — profile, Firebase identity/status, desired vs
  delivered claims, entitlements, wallet summary, and recent admin actions.
- `GET /api/admin/users/:userId/claim-deliveries` — outbox status/retry history.

List/detail responses never include tokens, passwords, OAuth secrets, or raw
Admin credentials. Unknown or unmapped Firebase identities are visible as
reconciliation exceptions, not silently attached by email.

## Typed entitlements and claims

Add `user_entitlement` rows with `userId`, `code`, `tier`, `status`, `startsAt`,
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
joining can show activation-pending state before SQL/Firebase delivery
completes.

Rules:

- `setCustomUserClaims` replaces the object: fetch/merge existing claims first.
- Remove expired/revoked values; additive-only updates leave stale privileges.
- A scheduled reconciliation job removes expired entitlements, repairs drift,
  and retries failed outbox deliveries.
- Nest entitlement guards also reject an expired `premiumExpiresAt` before
  costly work, so access does not depend solely on the worker schedule.
- After admin changes, the client calls `getIdToken(true)` when connected;
  otherwise the next token issuance picks up the new claims.

Proposed mutation endpoint:

- `PATCH /api/admin/users/:userId/entitlements` with typed codes/tiers/expiry and
  a required reason. Return desired state plus delivery status, not a false
  claim that Firebase was updated synchronously.

## Disable, ban, and session revocation

Add `auth_identity` with unique `(provider, subject)` → stable `user.id` mapping.
Firebase UID is not assumed to equal the application user ID.

Ban workflow:

1. In one DB transaction set `banned`, `banReason`, optional `banExpires`, and
   enqueue the auth projection.
2. Delivery calls `updateUser(uid, { disabled: true })`, then
   `revokeRefreshTokens(uid)`, then merges `banned: true` into custom claims.
3. Protected Nest routes use `verifyIdToken(token, true)` where immediate
   kickout is required. API Gateway alone does not check revocation.
4. Record actor, target, reason, before/after state, and outcome in admin audit.

Unban workflow re-enables Firebase, clears ban claims, revokes old refresh
tokens so clients must establish fresh sessions, and records the action.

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

## Firebase Admin facade

Create `apps/nest/src/auth/admin/firebase-auth.gateway.ts` with narrow methods:
`getUser`, `listUsers`, `setCustomClaims`, `setDisabled`, and
`revokeRefreshTokens`. Keep SDK types behind the facade so tests use fakes.

Suggested files:

- `apps/nest/src/auth/admin/firebase-auth.{gateway,service}.ts`
- `apps/nest/src/auth/identity/identity.service.ts`
- `apps/nest/src/auth/claims/{claims,claim-outbox,reconciliation}.ts`
- `apps/nest/src/admin/users/*` and `jobs/auth-admin-reconcile/main.ts`

Schema additions go through Drizzle in `packages/db/src/postgres/schema/`:
`auth_identity`, `auth_claim_outbox`, and `user_entitlement`. Do not hand-edit
Better Auth's generated `auth.schema`.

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

1. **Identity + facade:** schema, mapping, Admin SDK gateway, fake-based tests.
2. **Read-only admin:** paginated DB list and combined user detail.
3. **Entitlements:** typed DTOs, desired-state transaction, outbox, reconciliation,
   expiry guard, and delivery status UI.
4. **Ban/revoke:** disable/unban/revoke endpoints, temporary-ban worker, audit.
5. **Credits + UI:** reuse grants, optional availability claim, detail drawer,
   claim editor, ban controls, and delivery/error states.
6. **Hardening:** revocation policy, backfill, drift repair, alerts, and staging.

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
