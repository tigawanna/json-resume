# Firebase Admin user inspector

Laptop-only helper (not a cloud stack). Production GCP is
[`infra/gcp`](../../infra/gcp/README.md).

Small CLI for agents to check Firebase Auth user state and the custom-claims
projection. It uses the Admin SDK, reads a local service-account JSON, and
prints **one JSON object on stdout** (logs go to stderr).

## Setup

1. Copy `service-account.example.json` to `service-account.json` in this folder
   and fill in the real values. That filename is gitignored; never commit it.
2. Or set `FIREBASE_SERVICE_ACCOUNT_PATH` to a key outside the repo.

To point at the local Auth emulator instead, set
`FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099` and `FIREBASE_PROJECT_ID`. No
service-account file is used in that mode.

## Commands

```bash
pnpm --filter @repo/firebase-admin-cli start -- get alice@example.com
pnpm --filter @repo/firebase-admin-cli start -- get --uid <firebase-uid>
pnpm --filter @repo/firebase-admin-cli start -- get --phone +15551234567
pnpm --filter @repo/firebase-admin-cli start -- list --limit 50
pnpm --filter @repo/firebase-admin-cli start -- list --verified --limit 100
pnpm --filter @repo/firebase-admin-cli start -- list --match alice --limit 100
pnpm --filter @repo/firebase-admin-cli start -- list --page-token <token>
```

A positional value containing `@` is treated as an email, one starting with
`+` as a phone, and anything else as a UID. `--limit` maxes out at 1000.

## Output shape

```jsonc
{
  "command": { "kind": "get", "selector": { "field": "email", "value": "..." } },
  "checkedAt": "2026-12-04T00:00:00.000Z",
  "count": 1,
  "users": [
    {
      "uid": "...",
      "email": "...",
      "emailVerified": true,
      "disabled": false,
      "claims": {
        "status": "checked", // checked | none | unverified
        "value": { "entitlements": ["premium"], "...": "full claims object" },
        "bytes": 123,
      },
      "derived": {
        "entitlements": ["premium"],
        "isPremium": true,
        "onWaitlist": true,
        "creditsAvailable": true,
        "appRole": null,
        "claimVersion": 1,
      },
      "raw": { "...": "the complete UserRecord.toJSON() object" },
    },
  ],
  "notes": [],
}
```

The feature gate is explicit: `derived` is populated **only for verified
users**. Unverified users get `claims.status: "unverified"` and `derived:
null`, while `raw` always contains the whole user record so nothing is lost.

`--verified` / `--unverified` and `--match` filter a fetched page client-side
(Firebase's `listUsers` cannot filter), so follow `nextPageToken` to scan every
page. `--match` does a case-insensitive substring search over uid, email, and
phone number.

## Notes

- This is a read-only inspection tool. No claim edits, bans, or disable calls.
- It does not read Postgres; claims are only a projection of SQL state.
- `pnpm --filter @repo/firebase-admin-cli check-types` type-checks the source.
