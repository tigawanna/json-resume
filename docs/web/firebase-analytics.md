# Firebase Analytics (web)

GA4 wiring for the TanStack Start app. The Firebase web config already carries
`measurementId` (`apps/web/src/lib/firebase/config.ts`); no Admin credential or
service-account JSON is involved.

## What is wired

| File                                              | Role                                                                       |
| ------------------------------------------------- | -------------------------------------------------------------------------- |
| `apps/web/src/lib/firebase/app.ts`                | Shared named Firebase app, used by Auth and Analytics                       |
| `apps/web/src/lib/firebase/analytics.ts`          | Browser-only SDK wrapper: `page_view` and user identity                     |
| `apps/web/src/modules/analytics/register.ts`      | Subscribes to router navigations and auth snapshots                         |
| `apps/web/src/router.tsx`                         | Client-only entry point; lazy-loads the SDK and registers the subscriptions |

On every resolved client navigation the app logs GA4 `page_view` with
`page_path` (route pathname) and `page_location` (full browser URL). When the
auth snapshot changes, `setUserId` attaches the Firebase uid to later events;
sign-out clears it with `null`. No email, name, or ID token is sent to
Analytics. The uid is Firebase's pseudonymous identifier, not a product user ID.

## Enabling

`VITE_FIREBASE_ANALYTICS_ENABLED` is validated in
`apps/web/src/lib/env/client-env.ts`:

- Production builds: **on by default**.
- Development and tests: **off by default**, so local work and E2E runs do not
  send events to the live GA4 property.
- Set `VITE_FIREBASE_ANALYTICS_ENABLED=true` to opt in locally (for GA4
  DebugView), or `=false` to force it off in production.

Vite inlines `VITE_*` at startup: restart `pnpm --dir apps/web dev` after
changing `.env`. The key is declared in `.env.example`, `turbo.json`'s build
`env` list, and the `apps/web/Dockerfile` build args; container builds default
to enabled.

## Verification

With the flag on locally, sign in, navigate between two routes, then sign out.
GA4 Realtime should show `page_view` events with the expected `page_path`, and
DebugView should show the user ID set and cleared. Unit tests for the wiring use
fakes and never contact Firebase: `pnpm --filter web test`.

Unsupported browsers and blocked storage are non-fatal: the wrapper catches
initialization errors and turns every call into a no-op. Analytics is never
initialized during SSR.
