# Firebase

Single runbook for Auth, Analytics, Hosting rewrite rules, and how Nest uses
Firebase. **Deploy order** (Nest, Gateway URL, web `VITE_NEST_API_URL`, GitHub
secrets) lives in [Deployment](deployment.md).

Firebase is the only product identity. The browser session is Firebase; Nest
never owns login. Postgres still owns application `user.id`, roles, bans,
entitlements, and credits. Custom claims are a compact projection of that SQL
state, not a second source of truth.

Status: Firebase-only auth is implemented. No GCP/production cutover is
authorized until [Deployment](deployment.md) staging gates pass.

## Topology

```text
Direct/local:
Browser → Firebase Auth → Nest (verify Firebase ID token) → Postgres

Gateway:
Browser → Firebase Auth → API Gateway (Firebase JWT)
        → Cloud Run/Nest (Google backend IAM + claim guards) → Postgres
```

- Browser `Authorization` on local/direct calls is `Bearer <Firebase ID token>`.
- Behind API Gateway, `Authorization` is a Google backend ID token.
  `X-Apigateway-Api-Userinfo` holds gateway-validated Firebase claims (base64url).
  Nest checks `GATEWAY_BACKEND_AUDIENCE` and `GATEWAY_SERVICE_ACCOUNT_EMAIL`
  before parsing user info. User info alone is never trusted.
- Gateway checks signature, issuer, audience, and expiry. It does **not**
  authorize premium, waitlist, ban, or admin. Nest and Postgres do.
- Public Nest routes ignore forwarded identity and accept only a directly
  verified Firebase token.
- Web config (`apiKey`, `authDomain`, …) is public. Never commit Admin JSON,
  OAuth secrets, database URLs, or Pulumi secrets.

Project ID in this repo: **`mkulima-mdogo-92c1b`**. `.firebaserc` `default` and
`apps/web/src/lib/firebase/config.ts` `projectId` must stay the same ID.

## Files

| Path                                 | Role                                                        |
| ------------------------------------ | ----------------------------------------------------------- |
| `firebase.json`                      | Auth providers, Hosting `public`/`rewrites`, emulator ports |
| `.firebaserc`                        | CLI project ID                                              |
| `apps/web/src/lib/firebase/`         | App, Auth SDK, Analytics SDK, public config                 |
| `apps/web/src/services/auth/`        | `authService` singleton; Firebase session is the viewer     |
| `apps/web/src/lib/env/client-env.ts` | Validated `VITE_*`                                          |
| `apps/nest` Auth modules             | `verifyIdToken`, identity map, claims outbox                |

There is no `VITE_AUTH_PROVIDER` / `AUTH_PROVIDER` switch.

## Client session

`AuthService` is Firebase-only. `useViewer` reads that snapshot. Login does not
call Nest `/viewer` or `/me`. Nest still receives the ID token on product APIs
(credits, waitlist, sync).

| Operation                  | Contract                                        |
| -------------------------- | ----------------------------------------------- |
| `getSnapshot` / `observe`  | `loading` / `authenticated` / `unauthenticated` |
| Password and OAuth sign-in | Named inputs; popup OAuth; normalized errors    |
| `getIdToken`               | Fresh bearer or `null`; never in SSR HTML       |
| `refreshClaims`            | Force refresh after entitlement changes         |

Remaining client work: coordinated account deletion; GitHub REST token storage
(Firebase sign-in does not yield it); retry only on token-expiry failures.

## Server identity and claims

- Map `(firebase, uid)` → stable `user.id`. Never treat the Firebase UID as the
  Postgres ID. New subjects create a user; email collisions fail closed with
  `IDENTITY_LINK_REQUIRED` (no auto-link).
- Better Auth is gone. There is nothing to import.
- Merge claims before `setCustomUserClaims`, stay under 1,000 bytes, deliver
  through an idempotent outbox. SQL remains authoritative for balances and
  expiry.

Claim projection v1:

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

Free users: `entitlements: []`, `premium: null`, `creditsAvailable: false`.
`creditsAvailable` is a UX hint; Nest checks SQL before paid work. Never put
balances, ledger rows, or prices in the token.

Admin user list/detail, ban↔Firebase disable, and claim editors are still
incomplete. Postgres already holds bans and roles. Do not add Admin JSON to the
repo; Cloud Run uses ADC.

## Project and Console

1. Open [Firebase Console](https://console.firebase.google.com/) for
   `mkulima-mdogo-92c1b` (or change `.firebaserc` and `config.ts` together).
2. Add a **Web** app. Copy `apiKey`, `authDomain`, `projectId`, `storageBucket`,
   `messagingSenderId`, `appId`, optional `measurementId` into
   `apps/web/src/lib/firebase/config.ts`.
3. CLI once:

   ```bash
   npm install -g firebase-tools
   firebase login
   firebase use mkulima-mdogo-92c1b
   ```

4. Authentication → Sign-in method:

   - [ ] Email/Password
   - [ ] Google (Web client + consent screen; handler is
         `https://<authDomain>/__/auth/handler`)
   - [ ] GitHub (Console-only; same callback URL on the GitHub OAuth app)
   - [ ] Authorized domains: production origin, previews, and `localhost` if
         local work uses the live project. Every origin that serves
         `/auth/action` must be listed.
   - [ ] Templates: password-reset and verify-email continue URL
         `<web-origin>/auth/action`.

`firebase.json` declares `emailPassword` and `googleSignIn`. Add a real
`supportEmail` before `firebase deploy --only auth`. That command hits Google’s
provisioning API (no emulator). Keep it out of Turbo/tests. CI uses ADC or a
least-privilege service account, never a JSON key in git.

## Local emulator

```bash
firebase emulators:start --only auth
```

Auth `9099`, Emulator UI `1099`, hub `4400`. No `firebase login` required.

`apps/web/.env`:

```ini
VITE_NEST_API_URL=http://localhost:5040
VITE_FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
```

Restart `pnpm --dir apps/web dev` after changing `VITE_*`. Leave the emulator
host unset to use the live project. Nest `FIREBASE_AUTH_EMULATOR_HOST` is
local-only and must be empty in production.

Seed users in the Emulator UI or REST (`/identitytoolkit.googleapis.com/v1`,
omit `/projects/<id>/`). GitHub in the emulator accepts a fake `id_token`, not
a raw `access_token`. `continueUrl` domains are not validated locally.

`pnpm --filter web test` uses fakes and never talks to live Firebase.

## Analytics

Consent-gated GA4 on the shared Firebase app. No Admin credential.

- Production builds: on by default, still requires the cookie banner.
- Dev/E2E: off unless `VITE_FIREBASE_ANALYTICS_ENABLED=true`.
- Events: `page_view` (`page_path`, `page_location`); `setUserId` with the
  Firebase uid (cleared on sign-out); `app_error` volume only (scrubbed, no
  stacks). Sentry remains crash reporting.
- Register `screen_name`, `error_type`, `error_msg` as GA4 custom definitions
  if you want breakdowns.

See `apps/web/src/modules/analytics/` and `apps/web/src/lib/firebase/analytics.ts`.

## Hosting rewrite (must-ship)

`firebase.json` `hosting.public` is repo-relative `apps/web/.output/public`.
Rewrites **must** target `/spa-shell/index.html`, not `/index.html` (that file
is the prerendered landing page; hydrating it on `/dashboard` throws React
#418). Hosting also sends `Cross-Origin-Opener-Policy: same-origin-allow-popups`
so Google/GitHub popups can return the session.

Prerendered: `/`, `/privacy`, `/terms`. Everything else is the SPA shell.
Commands to build and publish are in [Deployment](deployment.md).

## Troubleshooting

| Symptom                              | Fix                                                                  |
| ------------------------------------ | -------------------------------------------------------------------- |
| `Failed to authenticate` on deploy   | `firebase login` or CI ADC; nothing was pushed                       |
| SPA shows landing / React #418       | Rewrite → `/spa-shell/index.html`                                    |
| Deployed app calls `localhost:5040`  | Bundle inlined local `.env`; rebuild with public `VITE_NEST_API_URL` |
| COOP / popup closes immediately      | Hosting `same-origin-allow-popups`; no proxy `same-origin`           |
| Action link rejected                 | Add origin to Authorized domains                                     |
| GitHub fails, Google works           | GitHub OAuth callback exactly `https://<authDomain>/__/auth/handler` |
| `.env` ignored                       | Restart Vite; `VITE_*` is compile-time                               |
| Raw `Firebase: Error (auth/…)` toast | Map SDK `code` via `authErrorMessage`                                |
| Emulator `404` on `accounts:*`       | Drop `/projects/<id>/` from the REST path                            |

## Sources

- [Custom claims](https://firebase.google.com/docs/auth/admin/custom-claims)
- [ID-token verification](https://firebase.google.com/docs/auth/admin/verify-id-tokens)
- [API Gateway Firebase auth](https://docs.cloud.google.com/api-gateway/docs/authenticating-users-firebase)
