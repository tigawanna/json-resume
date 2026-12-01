> **ARCHIVED — DO NOT USE FOR CURRENT WORK.** Superseded by
> [`docs/firebase.md`](../firebase.md) and [`docs/deployment.md`](../deployment.md).
> Kept only for provenance. Do not follow this file for architecture, env vars, or deploy steps.

# Firebase Analytics (web)

GA4 wiring for the TanStack Start app. The Firebase web config already carries
`measurementId` (`apps/web/src/lib/firebase/config.ts`); no Admin credential or
service-account JSON is involved.

## What is wired

| File                                              | Role                                                                  |
| ------------------------------------------------- | --------------------------------------------------------------------- |
| `apps/web/src/lib/firebase/app.ts`                | Shared named Firebase app, used by Auth and Analytics                 |
| `apps/web/src/lib/firebase/analytics.ts`          | Browser-only SDK wrapper: `page_view`, user identity, and `app_error` |
| `apps/web/src/modules/analytics/consent.ts`       | Accept/decline state, banner visibility, localStorage persistence     |
| `apps/web/src/modules/analytics/runtime.ts`       | Starts/stops analytics wiring as consent changes                      |
| `apps/web/src/modules/analytics/register.ts`      | Subscribes to router navigations and auth snapshots                   |
| `apps/web/src/modules/analytics/error-signals.ts` | Global error listeners, message scrubbing, render-error bridge        |
| `apps/web/src/components/consent/`                | Cookie banner shown to first-time visitors                            |
| `apps/web/src/router.tsx`                         | Client-only entry point that starts the analytics runtime             |

On every resolved client navigation the app logs GA4 `page_view` with
`page_path` (route pathname) and `page_location` (full browser URL). When the
auth snapshot changes, `setUserId` attaches the Firebase uid to later events;
sign-out clears it with `null`. No email, name, or ID token is sent to
Analytics. The uid is Firebase's pseudonymous identifier, not a product user ID.

## Error signals

A single custom event, `app_error`, reports error **volume** — not crashes.
`apps/web/src/modules/analytics/error-signals.ts` attaches global `error` and
`unhandledrejection` listeners and exposes `reportRenderError()`, which the
Sentry error boundary calls for React render errors. Parameters are:

- `screen_name` — the TanStack Router route ID (for example
  `/resumes/$resumeId`), so dynamic IDs never enter GA4.
- `error_type` — one of `uncaught_error`, `promise_rejection`, `render_error`.
- `error_msg` — a scrubbed, 100-character-capped message. URLs, emails, query
  values, UUIDs, opaque IDs, and long digit runs are replaced before sending.
  Non-Error rejection reasons become `Non-Error rejection`.

This is a low-cardinality signal, not a replacement for Sentry: there are no
stack traces, grouping, or symbolication. Sentry remains the crash-reporting
path. Errors are only bridged while analytics is enabled, so dev and E2E runs
stay silent. Errors thrown before the SDK finishes loading are not captured.

To see the breakdown in the Firebase Console, register `screen_name`,
`error_type`, and `error_msg` as custom dimensions under Analytics → Custom
Definitions. Without that, only the `app_error` event count is visible.

## Consent

Analytics is **off until the visitor accepts**. `modules/analytics/consent.ts`
keeps the choice in `localStorage` under `cravfted.analytics-consent`, and
`modules/analytics/runtime.ts` starts or stops the wiring whenever it changes.
Declining calls `setAnalyticsCollectionEnabled(false)`; the SDK never initializes
before acceptance. The choice can be changed from "Cookie settings" in the
landing footer, the landing mobile menu, the legal-pages nav, or the dashboard
sidebar. The banner itself links to the privacy policy, which discloses the
data sent and the cookie use.

## Enabling

`VITE_FIREBASE_ANALYTICS_ENABLED` is validated in
`apps/web/src/lib/env/client-env.ts`:

- Production builds: **on by default**, but still requires visitor consent.
- Development and tests: **off by default**, so local work and E2E runs do not
  send events or show the banner.
- Set `VITE_FIREBASE_ANALYTICS_ENABLED=true` to opt in locally (for GA4
  DebugView), or `=false` to force it off in production.

The privacy policy content lives in `apps/web/src/data/legal/privacy.ts`; keep
its analytics disclosure in sync with the data actually sent here.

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
