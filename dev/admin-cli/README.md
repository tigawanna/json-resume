# Admin CLI

Laptop-only helper (not a cloud stack). Production GCP is
[`infra/gcp`](../../infra/gcp/README.md).

Firebase Auth lookup plus a one-shot importer that copies **your** `sync_event`
rows from a Turso/SQLite dump into Postgres. It rewrites `user_id` to the
Firebase UID for that dump email. It does **not** harvest or materialize
projections.

## Setup

1. Copy `service-account.example.json` to `service-account.json` in this folder
   (or `dev/`, or the repo root) and fill in the real values. Gitignored.
2. Or set `FIREBASE_SERVICE_ACCOUNT_PATH`.

To point at the local Auth emulator instead, set
`FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099` and `FIREBASE_PROJECT_ID`.

## Firebase commands

```bash
pnpm --filter @repo/admin-cli start -- get alice@example.com
pnpm --filter @repo/admin-cli start -- get --uid <firebase-uid>
pnpm --filter @repo/admin-cli start -- list --limit 50 --verified
```

A positional value containing `@` is treated as an email, one starting with
`+` as a phone, and anything else as a UID. Output is one JSON object on stdout.

`derived` claims are populated **only for verified users**. This inspector is
read-only: no claim edits, bans, or disable calls.

## Event migrator

Default dump is `.local-db/json-resume-latest.db`. It takes the dump account
that owns events (or `--email`), looks that email up in Firebase Admin, and
inserts only that user's `sync_event` rows with `user_id` set to the Firebase
UID mapped through `auth_identity` to the stable Postgres `"user".id`.
`global_seq` is assigned by Postgres. `projected_at` stays null.

If no app user exists for that email, the migrator creates `"user"` plus
`auth_identity` (Firebase uid is the subject, not the row id). If a user with
that email already exists, it links the Firebase subject to them.

```bash
pnpm --filter @repo/admin-cli start -- migrate-events --dry-run
pnpm --filter @repo/admin-cli start -- migrate-events
POSTGRES_URL='postgresql://…' pnpm --filter @repo/admin-cli start -- migrate-events --confirm-prod
```

`pnpm --filter @repo/admin-cli check-types` type-checks the source.
