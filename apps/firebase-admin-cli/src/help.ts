export const HELP = `Firebase Admin user inspector

Usage:
  start get <uid|email>              Look up one user (or use --uid / --email / --phone)
  start list [--limit N]             List users from Firebase Auth
         [--page-token T]            Continue a paginated list
         [--verified|--unverified]   Keep only users matching emailVerified
         [--match TEXT]              Search uid / email / phone in the page
  start --help                       Show this message

Selectors for get:
  positional value containing '@' is treated as an email,
  a value starting with '+' is treated as a phone number,
  anything else is treated as a UID.

Output is one JSON object on stdout. Each user includes:
  claims.status    checked | none | unverified
  claims.value     full custom-claims object (when present)
  derived          verified-only projection of the claims we care about
  raw              the complete UserRecord.toJSON() object

Environment:
  FIREBASE_SERVICE_ACCOUNT_PATH   Path to the service-account JSON
                                  (default: ./service-account.json)
  FIREBASE_PROJECT_ID             Project ID (default: from service account)
  FIREBASE_AUTH_EMULATOR_HOST     Use the local Auth emulator (no credential)

Examples:
  pnpm --filter @repo/firebase-admin-cli start -- get alice@example.com
  pnpm --filter @repo/firebase-admin-cli start -- list --limit 50 --verified
`;
