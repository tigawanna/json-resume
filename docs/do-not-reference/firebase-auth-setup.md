> **ARCHIVED — DO NOT USE FOR CURRENT WORK.** Superseded by
> [`docs/firebase.md`](../firebase.md) and [`docs/deployment.md`](../deployment.md).
> Kept only for provenance. Do not follow this file for architecture, env vars, or deploy steps.

# Firebase Auth setup (web)

Runbook for Email/Password, Google and GitHub sign-in with the Auth Emulator and
Firebase. Web/Nest are Firebase-only with no provider switch or fallback; GCP
cutover gates live in
[Firebase Auth + GCP migration](../firebase-auth-gcp-migration.md).

> **Web deploy:** production Hosting rewrite rules are mandatory. See
> [Firebase Hosting (web)](firebase-hosting.md); falling back to `/index.html`
> breaks SPA routes.

## Files and ownership

| File                                  | Role                                                                                   |
| ------------------------------------- | -------------------------------------------------------------------------------------- |
| `firebase.json` (root)                | `auth.providers` declaration and emulator ports                                        |
| `.firebaserc` (root)                  | CLI project ID; must match `firebaseConfig.projectId` so emulator users show in the UI |
| `apps/web/src/lib/firebase/config.ts` | Public web config, `AUTH_ACTION_PATH`, `authActionUrl()`                               |
| `apps/web/src/lib/firebase/auth.ts`   | SDK wrapper; connects the emulator, wraps sign-in/reset/verify                         |
| `apps/web/src/services/auth/index.ts` | Singleton `authService`; passes the emulator host to the gateway                       |
| `apps/web/src/lib/env/client-env.ts`  | Validated, statically read `VITE_*` values                                             |
| `apps/web/.env`                       | Private local values (gitignored); `.env.example` is the committed template            |

Firebase web config/browser API key are public. Never commit or expose OAuth
secrets, Admin keys, or service-account JSON through `VITE_*`; Vite inlines them.

Nest on `http://localhost:5040` is a separate process and is still required for
`/api/credits`; it is unrelated to Firebase session switching.

## Create the Firebase project and web app

This repo targets project **`mkulima-mdogo-92c1b`**. `.firebaserc` `default` and
`firebaseConfig.projectId` in `apps/web/src/lib/firebase/config.ts` must stay the
same ID. Skip to [Local development](#local-development-with-the-emulator) if
the project and web app already exist.

1. Open [Firebase Console](https://console.firebase.google.com/) with the billing
   project owner. Add/open `mkulima-mdogo-92c1b` when matching this repo; otherwise
   change `.firebaserc` and `config.ts` together. Analytics is optional; see
   [Firebase Analytics](firebase-analytics.md).
2. **Add app** → **Web** (`</>`). Copy `firebaseConfig` (`apiKey`, `authDomain`,
   `projectId`, `storageBucket`, `messagingSenderId`, `appId`, optional
   `measurementId`) into `apps/web/src/lib/firebase/config.ts`; never add Admin
   JSON, service-account keys, or OAuth secrets.
3. Confirm `.firebaserc`:

   ```json
   { "projects": { "default": "mkulima-mdogo-92c1b" } }
   ```

4. Install/login to the CLI once:

   ```bash
   npm install -g firebase-tools
   firebase login
   firebase use mkulima-mdogo-92c1b
   firebase projects:list
   ```

5. Enable **Authentication** in the Console, then configure the providers below.
   Enable **Hosting** only if shipping the static web app; rewrite rules and
   git-push deploy are in [Firebase Hosting](firebase-hosting.md).

Only a **new** web app needs new config/`appId`; Hosting deploy uses a service
account, not this web `appId`.

## Local development with the emulator

1. Use Node >= 22 and start Auth from the repository root. No `firebase login`
   is needed for the emulator:

   ```bash
   firebase emulators:start --only auth
   ```

   This uses `mkulima-mdogo-92c1b`. Auth/UI/hub use ports `9099`, `1099/auth`, and
   `4400`; only those services run, and web serves `/auth/action`.

2. Put local values in `apps/web/.env` (copy from `.env.example`):

   ```ini
   VITE_NEST_API_URL=http://localhost:5040
   VITE_FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
   ```

   Restart `pnpm --dir apps/web dev` after changing `.env`; Vite inlines `VITE_*`
   at startup. `VITE_NEST_API_URL` stays required. Leave the emulator host unset
   to talk to the live project. There is no `VITE_AUTH_PROVIDER` switch.

3. `client-env.ts` validates the host, `services/auth/index.ts` passes it to
   `createFirebaseAuthGateway`, and `lib/firebase/auth.ts` calls
   `connectAuthEmulator` once.

### Providers and test data in the emulator

All three providers work without Console config. Seed in the Emulator UI or REST;
paths omit the project ID and any `key` works:

```bash
BASE=http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1
KEY=fake-api-key

# Email/Password
curl -X POST "$BASE/accounts:signUp?key=$KEY" -H 'Content-Type: application/json' \
  -d '{"email":"dev@example.com","password":"Test123!","returnSecureToken":true}'

# Password reset email (continueUrl is the bare web action path)
curl -X POST "$BASE/accounts:sendOobCode?key=$KEY" -H 'Content-Type: application/json' \
  -d '{"requestType":"PASSWORD_RESET","email":"dev@example.com","continueUrl":"http://localhost:3040/auth/action"}'

# Google or GitHub with a fake id_token (JSON or JWT payload with sub/email)
curl -X POST "$BASE/accounts:signInWithIdp?key=$KEY" -H 'Content-Type: application/json' \
  -d '{"postBody":"id_token=<fake-jwt>&providerId=google.com","requestUri":"http://localhost:3040","providerId":"google.com","returnSecureToken":true}'
```

`authActionUrl()` builds `<web-origin>/auth/action` from `window.location.origin`
(SSR fallback `http://localhost:3040`). The emulator prints the action link with
`mode` and `oobCode`; open it to exercise the route once the UI exists.

Verified emulator behavior:

- `continueUrl` domains are **not** validated locally; production enforces
  Authorized Domains.
- GitHub accepts a fake `id_token` but returns 501 for `access_token`
  credentials. Use popup/fake-IdP, not a raw OAuth access token.
- A path containing `/projects/<id>/` before `accounts:*` returns 404; drop it.

Run `pnpm --filter web test` for fake-based unit tests; they never contact live
Firebase. Emulator checks are optional and local only.

## Production

### 1. Console configuration

- [ ] Auth → Sign-in method → **Email/Password**: enable.
- [ ] **Google**: enable the Web client ID/secret and OAuth consent screen;
      Firebase manages `https://<authDomain>/__/auth/handler`.
- [ ] **GitHub**: enable the OAuth app ID/secret with the same callback. It has no
      `firebase.json` key and is Console-only.
- [ ] **Authorized domains**: add the production origin, every preview origin
      used for testing, and `localhost` if local dev uses the live project.
      Every origin serving `/auth/action` must be listed.
- [ ] **Templates**: set password-reset and verify-email action URLs to
      `<web-origin>/auth/action`; keep the Console fallback consistent with
      `actionCodeSettings.url`.

### 2. Declarative config and deploy

`firebase.json` declares `emailPassword: true` and a `googleSignIn` block. Add a
real `supportEmail` before deploying Google; it is intentionally omitted because
it is project-specific. With an authenticated CLI:

```bash
firebase login
firebase deploy --only auth --project mkulima-mdogo-92c1b
```

Without login it fails with "Failed to authenticate" and changes nothing. Keep
it out of Turbo/builds/tests; CI uses a least-privilege service account or ADC,
never a repo JSON key.

### 3. Web build configuration

Set `VITE_NEST_API_URL` to the production Nest/Gateway origin and leave
`VITE_FIREBASE_AUTH_EMULATOR_HOST` unset. Add new `VITE_*` keys to `turbo.json`'s
`build.env` (and Docker build args only for container builds) to avoid stale
values. `client-env.ts` fails fast on missing required values.

### 4. Smoke test after cutover

- Sign up, receive verification email, open its link, and confirm the unverified
  banner clears after `reloadUser()`.
- Forgot password → reset email → link → new password → sign in.
- Google and GitHub popups both return to the app with a session.
- Direct/local requests send `Authorization: Bearer <Firebase ID token>`. Nest is
  Firebase-only and requires `FIREBASE_PROJECT_ID`; there is no `AUTH_PROVIDER`
  setting. New Firebase subjects get fresh stable app users. The old Better Auth
  dataset was dev-only, so no import/backfill exists; email collisions fail closed.
- Behind API Gateway, Nest verifies the Google backend token and validated user
  info. Production also requires `GATEWAY_BACKEND_AUDIENCE` and
  `GATEWAY_SERVICE_ACCOUNT_EMAIL`; the emulator host must be unset.
- `/api/credits` additionally requires a SQL premium entitlement, granted by the
  waitlist promotion.

## Troubleshooting

| Symptom                                        | Fix                                                                                                                      |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `Failed to authenticate` on deploy             | Run `firebase login` or provide CI ADC; nothing was deployed                                                             |
| `501 github.com sign-in with credentials`      | Use `id_token` / popup, not `access_token`                                                                               |
| `404` on `accounts:*` REST calls               | Remove `/projects/<id>/` from the emulator URL path                                                                      |
| Action link rejected in production             | Add the origin to Authorized Domains                                                                                     |
| Emulator port already in use                   | A previous `firebase emulators:start` is still running; check `:4400`                                                    |
| `.env` value ignored by the web app            | Restart the dev server; Vite inlines `VITE_*` only at startup                                                            |
| `/auth/action` opens with no `mode`/`oobCode`  | The handler redirected to the bare `continueUrl`; keep it at `/auth/action` and let Firebase append `mode` and `oobCode` |
| Toast says `Firebase: Error (auth/...)`        | Map the stable SDK `code` with `authErrorMessage`; do not show raw SDK messages                                          |
| Hosting fallback serves landing on SPA URLs    | Use `/spa-shell/index.html`, not `/index.html`; see [Firebase Hosting](firebase-hosting.md)                              |
| Deployed app fetches `localhost:5040/api/...`  | Build inlined local `.env`; rebuild with a public `VITE_NEST_API_URL`. Production bundles now fail fast on loopback URLs |
| `Cross-Origin-Opener-Policy ... window.closed` | Popup sign-in needs opener access; Hosting sends `same-origin-allow-popups`. Override any proxy that sets `same-origin`  |
| GitHub fails but Google works                  | Register `https://<authDomain>/__/auth/handler` exactly in the GitHub OAuth app; `authDomain` is `crafted.tigawanna.vip` |
