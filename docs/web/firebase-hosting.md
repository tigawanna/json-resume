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

## Production deploy reality

- `firebase deploy --only hosting` requires `firebase login` (or CI ADC).
  Without it the command stops at `Failed to authenticate` before reading the
  config. No production deploy was attempted in this workspace.
- `firebase deploy --only auth` has **no emulator target**: firebase-tools calls
  Google's provisioning API with the project ID. It cannot be used to configure
  the Auth emulator and must not be run against a live project without explicit
  authorization.
- Build with the production `VITE_NEST_API_URL` and leave
  `VITE_FIREBASE_AUTH_EMULATOR_HOST` unset; `VITE_*` values are inlined into the
  static bundle. A bundle carrying `127.0.0.1:9099` will point real users at a
  local emulator.
- Static Hosting serves only the client build. Product APIs still come from
  Nest; a full SSR deploy would need a server target, which is not in use here.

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
| `Failed to authenticate` on deploy                  | Run `firebase login` or provide CI ADC; nothing was deployed             |
