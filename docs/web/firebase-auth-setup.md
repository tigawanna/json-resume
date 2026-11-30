# Firebase Auth setup (web)

Runbook for configuring Email/Password, Google and GitHub sign-in locally against
the Auth Emulator and in the deployed Firebase project. For migration scope and
sequencing, use
[Firebase Auth + GCP migration](../firebase-auth-gcp-migration.md) instead; this
document only answers "what do I set where".

> **Web deploy:** the production Hosting rewrite rules are mandatory. See
> [Firebase Hosting (web)](firebase-hosting.md) before deploying the static
> build; a fallback to `/index.html` breaks every SPA route.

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

The Firebase web config and browser API key are public, not secrets. OAuth client
secrets, Admin SDK keys and service-account JSON must never be committed or
exposed through `VITE_*` (Vite inlines those into the browser bundle).

Nest on `http://localhost:5040` is a separate process and is still required for
`/api/credits`; it is unrelated to Firebase session switching.

## Create the Firebase project and web app

This repo already targets project **`mkulima-mdogo-92c1b`**. `.firebaserc`
`default` and `firebaseConfig.projectId` in
`apps/web/src/lib/firebase/config.ts` must stay the same ID. Skip to
[Local development](#local-development-with-the-emulator) if that project and
web app already exist in the Console.

1. Open [Firebase Console](https://console.firebase.google.com/) and sign in
   with the Google account that owns the GCP billing project.
2. **Add project** (or open the existing one). Use ID `mkulima-mdogo-92c1b` if
   you are matching this repo; otherwise change `.firebaserc` and `config.ts`
   together. Google Analytics is optional (`measurementId` in `config.ts`); see
   [Firebase Analytics](firebase-analytics.md) for the web wiring.
3. In the project, **Add app** → **Web** (`</>`). Nickname it (for example
   `cravfted-web`). You do **not** need to tick Hosting in this step; Hosting
   is configured from root `firebase.json` later.
4. Copy the `firebaseConfig` object Firebase shows (`apiKey`, `authDomain`,
   `projectId`, `storageBucket`, `messagingSenderId`, `appId`, `measurementId`)
   into `apps/web/src/lib/firebase/config.ts`. That object is public. Never paste
   Admin SDK JSON, a service-account key, or OAuth **client secrets** there.
5. Confirm `.firebaserc` is:

   ```json
   { "projects": { "default": "mkulima-mdogo-92c1b" } }
   ```

6. Install the CLI and log in once:

   ```bash
   npm install -g firebase-tools
   firebase login
   firebase use mkulima-mdogo-92c1b
   firebase projects:list
   ```

7. Turn on **Authentication** in the Console (Get started). Then enable
   providers under [Production → Console configuration](#1-console-configuration).
8. Turn on **Hosting** if you will ship the static web app. Required rewrite
   rules and git-push deploy are in
   [Firebase Hosting (web)](firebase-hosting.md).

Re-copy config only if you create a **new** web app in the Console. Creating a
second web app issues a new `appId`; the old one keeps working until you delete
it. GitHub Hosting deploy uses a **service account**, not this web `appId`.

## Local development with the emulator

1. Install the Firebase CLI (`firebase --version`) and use Node >= 22. No
   `firebase login` is needed for the emulator.
2. Start Auth from the repository root:

   ```bash
   firebase emulators:start --only auth
   ```

   This uses the `mkulima-mdogo-92c1b` project from `.firebaserc`. Auth listens on
   `127.0.0.1:9099`, the Emulator UI on `http://127.0.0.1:1099/auth`, and the hub
   on `4400`. Only Auth, UI, logging and hub run — there is **no** Firebase
   Hosting or Functions emulator here. The `/auth/action` email-action route is
   served by the web dev server, not by Firebase.

3. Put local values in `apps/web/.env` (copy from `.env.example`):

   ```ini
   VITE_NEST_API_URL=http://localhost:5040
   VITE_FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
   ```

   Restart `pnpm --dir apps/web dev` after changing `.env`: Vite inlines `VITE_*`
   at startup. `VITE_NEST_API_URL` stays required. Leave the emulator host unset
   to talk to the live project. There is no `VITE_AUTH_PROVIDER` switch in the
   web app today — the `authService` singleton is Firebase-only.

4. How the connection works: `client-env.ts` validates
   `VITE_FIREBASE_AUTH_EMULATOR_HOST` through a direct `import.meta.env` read,
   `services/auth/index.ts` passes it to `createFirebaseAuthGateway`, and
   `lib/firebase/auth.ts` calls `connectAuthEmulator` once with
   `{ disableWarnings: true }`.

### Providers and test data in the emulator

Email/Password, Google and GitHub all work in the emulator with no Console
configuration. Seed accounts in the Emulator UI, or call the REST API — note
that emulator REST paths omit the project ID and any `key` works:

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
(SSR fallback `http://localhost:3040`), matching the web dev port. The emulator
prints the generated action link, including `mode=resetPassword` /
`mode=verifyEmail` and `oobCode`, to the terminal running it. Open that link to
exercise the route once the UI exists.

Emulator-specific behavior, verified against a running instance:

- `continueUrl` domains are **not** validated locally; production enforces
  Authorized Domains.
- GitHub accepts a fake `id_token` but returns 501 for `access_token`
  credentials. Use the popup/fake-IdP flow, not a raw OAuth access token.
- A path containing `/projects/<id>/` before `accounts:*` returns 404; drop it.

Run `pnpm --filter web test` for unit tests; they use fakes and never contact
live Firebase. Emulator-based checks are optional and local only.

## Production

### 1. Console configuration

- [ ] Auth → Sign-in method → **Email/Password**: enable.
- [ ] Auth → Sign-in method → **Google**: enable with the Web client ID/secret and
      an OAuth consent screen. Firebase manages the redirect URI
      `https://<authDomain>/__/auth/handler`.
- [ ] Auth → Sign-in method → **GitHub**: enable with the OAuth app client
      ID/secret and callback `https://<authDomain>/__/auth/handler`. This provider
      has no `firebase.json` key and can only be toggled in the Console.
- [ ] Auth → Settings → **Authorized domains**: add the production origin, every
      Vercel preview origin used for testing, and `localhost` if you ever point
      local dev at the live project. `authActionUrl()` derives its URL from the
      active origin, so every origin serving `/auth/action` must be listed.
- [ ] Auth → Templates → **Password reset** and **Verify email**: set the action
      URL to `<web-origin>/auth/action`. Code passes the same value via
      `actionCodeSettings.url`; keep the Console fallback consistent.

### 2. Declarative config and deploy

`firebase.json` declares `emailPassword: true` and a `googleSignIn` block. Add a
real `supportEmail` there before deploying Google; it is intentionally omitted
because it is project-specific. Then, with an authenticated CLI:

```bash
firebase login
firebase deploy --only auth --project mkulima-mdogo-92c1b
```

Without login the command fails immediately with "Failed to authenticate" and
changes nothing — that is expected, not a config error. Do not add this to
Turbo, ordinary builds, or tests. In CI, authenticate with a least-privilege
service account supplied by the CI secret store (or ADC on Cloud Run), never
with a JSON key in the repo.

### 3. Web build configuration

Set `VITE_NEST_API_URL` to the production Nest origin and **leave
`VITE_FIREBASE_AUTH_EMULATOR_HOST` unset**. New `VITE_*` keys must be added to
the `build.env` list in `turbo.json` and to `apps/web/Dockerfile` build args if
container builds need them; otherwise cached or container builds can use stale
values. `client-env.ts` fails fast at boot when a required value is missing.

### 4. Smoke test after cutover

- Sign up, receive the verification email, open its action link, and confirm the
  unverified banner clears after `reloadUser()`.
- Forgot password → reset email → link → new password → sign in.
- Google and GitHub popups both return to the app with a session.
- The browser sends `Authorization: Bearer <Firebase ID token>` to Nest. Set
  `AUTH_PROVIDER=firebase` and `FIREBASE_PROJECT_ID` in Nest to use the bearer
  verifier and identity mapping. New Firebase subjects get a stable app user;
  existing emails fail closed with `IDENTITY_LINK_REQUIRED` until an explicit
  linking/backfill flow is available. `/api/credits` additionally requires a
  SQL premium entitlement, granted by the waitlist promotion.

## Troubleshooting

| Symptom                                       | Fix                                                                                                                                                                                                      |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Failed to authenticate` on deploy            | Run `firebase login` or provide CI ADC; nothing was deployed                                                                                                                                             |
| `501 github.com sign-in with credentials`     | Use `id_token` / popup, not `access_token`                                                                                                                                                               |
| `404` on `accounts:*` REST calls              | Remove `/projects/<id>/` from the emulator URL path                                                                                                                                                      |
| Action link rejected in production            | Add the origin to Authorized Domains                                                                                                                                                                     |
| Emulator port already in use                  | A previous `firebase emulators:start` is still running; check `:4400`                                                                                                                                    |
| `.env` value ignored by the web app           | Restart the dev server; Vite inlines `VITE_*` only at startup                                                                                                                                            |
| `/auth/action` opens with no `mode`/`oobCode` | The action handler redirected to the bare `continueUrl` after applying it; the page offers a fresh link. Keep `continueUrl` at the bare `/auth/action` path and let Firebase append `mode` and `oobCode` |
| Toast says `Firebase: Error (auth/...)`       | Raw SDK messages must not be shown; `authErrorMessage` maps the stable `code` to user-facing text                                                                                                        |
| Hosting fallback serves landing on SPA URLs   | Use `/spa-shell/index.html`, not `/index.html`; see [Firebase Hosting (web)](firebase-hosting.md)                                                                                                        |
