> **ARCHIVED — DO NOT USE FOR CURRENT WORK.** Superseded by
> [`docs/firebase.md`](../firebase.md) and [`docs/deployment.md`](../deployment.md).
> Kept only for provenance. Do not follow this file for architecture, env vars, or deploy steps.

# Firebase Hosting (web)

Runbook for the **static** web deploy, its Hosting rewrite rules, and verified
emulator behavior. Provider/console and environment values still live in
[Firebase Auth setup (web)](firebase-auth-setup.md); migration sequencing lives
in [Firebase Auth + GCP migration](../firebase-auth-gcp-migration.md).

> **Production requirement:** the `rewrites` block below must be deployed in
> `firebase.json`, and its destination must be `/spa-shell/index.html`. Pointing
> it at `/index.html` serves the prerendered landing page to every SPA route and
> causes React hydration errors (#418) in production. See [Troubleshooting](#troubleshooting).

## Render model

The app is SPA-first: `defaultSsr: false` in `apps/web/src/start.ts`. Only four
documents are prerendered by `apps/web/vite.config.ts`:

| Output file                           | Purpose                                            |
| ------------------------------------- | -------------------------------------------------- |
| `.output/public/index.html`           | Landing page (`/`)                                 |
| `.output/public/privacy/index.html`   | Privacy policy (`/privacy`)                        |
| `.output/public/terms/index.html`     | Terms of service (`/terms`)                        |
| `.output/public/spa-shell/index.html` | Empty document used as the fallback for SPA routes |

`spa-shell` comes from `apps/web/src/routes/spa-shell/index.tsx`: an empty
`ssr: false` route whose only job is to produce a document with the right
scripts and no page markup. Auth, dashboard, waitlist and public-résumé routes
are client-rendered.

## Required `firebase.json`

These blocks sit alongside the existing `auth.providers` declaration:

```json
{
  "hosting": {
    "public": "apps/web/.output/public",
    "ignore": ["firebase.json", "**/.*", "**/node_modules/**"],
    "rewrites": [{ "source": "**", "destination": "/spa-shell/index.html" }]
  },
  "emulators": {
    "hosting": { "host": "127.0.0.1", "port": 5000 }
  }
}
```

Rules that are easy to get wrong:

- `public` **must be relative to the repo root** where `firebase.json` lives.
  An absolute path makes the emulator log the right directory but return `404`
  for every request.
- `rewrites` must target `/spa-shell/index.html`, not `/index.html`. The latter
  is the prerendered landing page; hydrating it on `/auth/signup` or `/dashboard`
  throws `Minified React error #418`. The client router eventually mounts the
  right page, but the error is logged and captured by error reporting.
- Keep `auth.providers` unchanged; Hosting and Auth config are independent.
- The rewrite only applies when no static file matches, so the three real
  prerendered pages are still served directly.

## Build and emulator deploy

```bash
pnpm --dir apps/web build
# expect index.html, privacy/index.html, terms/index.html, spa-shell/index.html
# under apps/web/.output/public

firebase emulators:exec --only hosting --project demo-cravfted \
  --config <config-with-isolated-ports> 'curl http://127.0.0.1:5000/'
```

Use a `demo-` project for emulator runs so no live project is contacted. If an
Auth emulator is already running, either stop it or use a temporary config that
moves `emulators.hub` and `emulators.logging` to free ports; a second CLI process
cannot bind the existing hub on `4400`. The emulator reads `hosting.public` and
`rewrites` at startup, so restart it after changing `firebase.json`.

Verified on the running emulator with the current build:

| Request              | Result                                                        |
| -------------------- | ------------------------------------------------------------- |
| `/`                  | `200` prerendered landing, no console errors                  |
| `/privacy`, `/terms` | `301` to trailing slash, then `200` prerendered legal content |
| `/auth/signup`       | `200` SPA shell, correct page after hydration, no errors      |
| `/dashboard`         | `200` SPA shell; CORS warning only when Nest is down          |
| `/waitlist`          | `200` SPA shell, correct page after hydration, no errors      |
| `/assets/*.js`       | `200` from the public directory                               |

## Production Hosting deploy

Run from the **repository root** (`firebase.json` and `.firebaserc` live there).
This publishes only the static web build. It does not start Nest, migrate the
database, or configure Auth providers.

1. Sign in once on this machine (or use CI ADC). Without credentials the CLI
   stops at `Failed to authenticate` before reading the config.

   ```bash
   firebase login
   firebase use mkulima-mdogo-92c1b
   ```

2. Build the client with **production** `VITE_*` values. Leave
   `VITE_FIREBASE_AUTH_EMULATOR_HOST` unset; Vite inlines env into the bundle,
   and a `127.0.0.1:9099` host sends real users at a local emulator. Set
   `VITE_NEST_API_URL` to the live Nest origin.

   ```bash
   VITE_NEST_API_URL=https://YOUR_GATEWAY_ORIGIN pnpm --dir apps/web build
   ```

   The `apps/web` command `pnpm firebase:deploy` runs this build automatically
   through its `prefirebase:deploy` hook. Set `VITE_NEST_API_URL` before the
   command so the production Gateway origin is inlined into the bundle. Do not
   build from a machine whose `apps/web/.env` still holds
   `http://localhost:5040`; Vite reads it when the shell variable is unset and
   the deployed bundle then fetches every API from the visitor's own machine
   (`ERR_CONNECTION_REFUSED` on `/api/viewer`). A bad origin never crashes the
   page: viewer reads surface one toast and credits reads fall back to an
   empty wallet until the next successful request.

   Confirm `apps/web/.output/public` contains `index.html`, `privacy/index.html`,
   `terms/index.html`, and `spa-shell/index.html`.

3. Preview locally against that build if you want a last check (optional):

   ```bash
   firebase emulators:start --only hosting --project mkulima-mdogo-92c1b
   ```

4. Deploy Hosting only:

   ```bash
   firebase deploy --only hosting --project mkulima-mdogo-92c1b
   ```

   Same as `firebase deploy --only hosting` after `firebase use`. The default
   Hosting URL is `https://mkulima-mdogo-92c1b.web.app` (and the matching
   `firebaseapp.com` domain). Add that origin under Auth → Authorized domains
   and point email-action templates at `<web-origin>/auth/action`.

Do **not** combine this with `firebase deploy --only auth` unless you intend to
push Auth provider config. `firebase deploy --only auth` has **no emulator
target**: firebase-tools calls Google's provisioning API. Do not add either
deploy command to Turbo, ordinary builds, or tests.

Static Hosting serves only the client. Product APIs still come from Nest; a
full SSR deploy would need a server target, which is not in use here.

## Git push deploy (GitHub → Hosting)

Firebase Hosting’s GitHub App deploys on **push to the live branch** and can
publish a **preview channel** per pull request. There is no GitHub Action in
this repo yet; the Console wizard creates
`.github/workflows/firebase-hosting-merge.yml` and
`firebase-hosting-pull-request.yml`. Do not commit those files until the build
step matches this monorepo.

### 1. Console connection

1. Open [Firebase Console](https://console.firebase.google.com/) → project
   `mkulima-mdogo-92c1b` → **Hosting**.
2. **Add a GitHub connection** (or **Set up GitHub**). Authorize the Firebase
   Hosting GitHub App on the repository that should deploy.
3. Pick the **live branch** (usually `main`). Enable **preview channels for
   PRs** if you want `https://<channel>--mkulima-mdogo-92c1b.web.app`.
4. Finish the wizard. It creates a Google Cloud service account, stores
   `FIREBASE_SERVICE_ACCOUNT_MKULIMA_MDOGO_92C1B` as a GitHub secret, and opens
   a PR (or commits) with the workflow files.

Alternatively, from a machine already `firebase login`’d:

```bash
firebase init hosting:github --project mkulima-mdogo-92c1b
```

### 2. Fix the generated workflow

The default `npm ci && npm run build` will not produce
`apps/web/.output/public`. Replace the build with pnpm from the **repo root**,
and pass production `VITE_*` as GitHub Actions secrets/variables. **Do not** set
`VITE_FIREBASE_AUTH_EMULATOR_HOST`.

Example live-channel job (keep the wizard’s `FirebaseExtended/action-hosting-deploy`
step and its `firebaseServiceAccount` / `channelId: live`):

```yaml
- uses: pnpm/action-setup@v4
  with:
    version: 10.27.0
- uses: actions/setup-node@v4
  with:
    node-version: 22
    cache: pnpm
- run: pnpm install --frozen-lockfile --ignore-scripts
- run: pnpm --dir apps/web build
  env:
    VITE_NEST_API_URL: ${{ secrets.VITE_NEST_API_URL }}
    VITE_SENTRY_DSN: ${{ secrets.VITE_SENTRY_DSN }}
    VITE_SYNC_PROJECTION_ENABLED: "false"
- uses: FirebaseExtended/action-hosting-deploy@v0
  with:
    repoToken: ${{ secrets.GITHUB_TOKEN }}
    firebaseServiceAccount: ${{ secrets.FIREBASE_SERVICE_ACCOUNT_MKULIMA_MDOGO_92C1B }}
    channelId: live
    projectId: mkulima-mdogo-92c1b
```

Add repository secrets (Settings → Secrets and variables → Actions):

| Secret                        | Value                                      |
| ----------------------------- | ------------------------------------------ |
| `VITE_NEST_API_URL`           | Public Nest origin (`https://…`, no slash) |
| `VITE_SENTRY_DSN`             | Optional; omit if unused                   |
| Service-account JSON (wizard) | Created by Firebase; do not commit it      |

`firebase.json` already points Hosting at `apps/web/.output/public` and rewrites
to `/spa-shell/index.html`. Do not let the wizard overwrite that `public` path
or the rewrite destination.

### 3. After the first successful deploy

- Auth → **Authorized domains**: add `mkulima-mdogo-92c1b.web.app`,
  `mkulima-mdogo-92c1b.firebaseapp.com`, any custom domain, and each **preview**
  Hosting hostname you use (`<channel>--mkulima-mdogo-92c1b.web.app`).
- Auth → Templates: action URL `<live-origin>/auth/action`.
- This pipeline does **not** deploy Nest, Auth providers, or run
  `firebase deploy --only auth`.

Restrict the live workflow to `push` on the live branch. Preview workflow on
`pull_request` is enough for SPA checks; product APIs still need a reachable
Nest origin in `VITE_NEST_API_URL`.

## Auth runtime lessons learned locally

- Firebase applies an email action and then redirects to the bare `continueUrl`.
  `/auth/action` therefore has to tolerate a missing `mode`/`oobCode`; its
  search schema catches invalid values to `undefined` and the page shows a
  recovery panel instead of throwing during route matching.
- Firebase error codes are stable but their `message` strings are SDK internals
  (`Firebase: Error (auth/email-already-in-use).`). `authErrorMessage` maps
  codes to user-facing text; never show the raw message in a toast.

## Troubleshooting

| Symptom                                             | Fix                                                                      |
| --------------------------------------------------- | ------------------------------------------------------------------------ |
| SPA routes show the landing page / React error #418 | Rewrite must point to `/spa-shell/index.html`, not `/index.html`         |
| Every emulator URL returns `404`                    | Use the repo-relative `hosting.public` path, not an absolute path        |
| `/privacy` or `/terms` returns `301`                | Normal trailing-slash redirect to the prerendered directory index        |
| Host/hub port already in use                        | Stop the running emulator or move `hub`/`logging` ports in a temp config |
| `CORS ... localhost:5040/api/credits`               | Nest is not running; unrelated to Hosting                                |
| Deployed app fetches `localhost:5040/api/viewer`    | Build inlined local `.env`; rebuild with a public `VITE_NEST_API_URL`    |
| COOP warning during GitHub/Google popup sign-in     | Hosting sends `same-origin-allow-popups`; remove a proxy's `same-origin` |
| `Failed to authenticate` on deploy                  | Run `firebase login` or provide CI ADC; nothing was deployed             |
| GitHub Action builds then Hosting 404 / empty       | Build must be `pnpm --dir apps/web build`; `public` is `.output/public`  |
| Preview channel Google/GitHub sign-in fails         | Add `*.web.app` preview host to Auth authorized domains                  |
