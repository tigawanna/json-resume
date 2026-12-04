export const HELP = `Admin CLI — Firebase Auth lookup and event-log import

Usage:
  start get <uid|email>              Look up one Firebase user
  start list [--limit N]             List Firebase Auth users
         [--page-token T]
         [--verified|--unverified]
         [--match TEXT]
  start migrate-events [options]     Copy dump sync_event rows into Postgres
  start --help

migrate-events options:
  --from <path>      SQLite dump (default: .local-db/json-resume-latest.db)
  --to <url>         Postgres URL (default: POSTGRES_URL or apps/nest/.env)
  --email <email>    Dump user email (default: the account that owns events)
  --batch <n>        Rows per INSERT (default: 250)
  --dry-run          Read dump + Firebase, write nothing
  --confirm-prod     Required when the target host is not localhost

Events only: Firebase uid is looked up, then mapped to Postgres "user".id
via auth_identity (created if missing). projected_at stays null. Existing
event_id rows are skipped.

Environment:
  FIREBASE_SERVICE_ACCOUNT_PATH   Service-account JSON
  FIREBASE_PROJECT_ID             Emulator / explicit project
  FIREBASE_AUTH_EMULATOR_HOST     Local Auth emulator
  POSTGRES_URL                    Target database

Examples:
  pnpm --filter @repo/admin-cli start -- get alice@example.com
  pnpm --filter @repo/admin-cli start -- migrate-events --dry-run
`;
