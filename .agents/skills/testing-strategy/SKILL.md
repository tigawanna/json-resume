---
name: testing-strategy
description: >-
  What to test in this repo: data ownership, HTTP contracts, AI routes, and
  security regressions. Use when adding or reviewing tests, choosing Nest vs
  Playwright coverage, naming tests, or proving one user cannot touch another
  user's résumé. Commands and PGBoxDB are the testing skill.
---

# Testing strategy

Data ownership is a first-class security invariant. Prefer small checks that
prove one user cannot read, update, replace, or delete another user's résumé
data over broad snapshots. How to run tests is `testing`. Nest module recipes
are `nestjs-testing`. Browser journeys to keep are `apps/web/e2e/TODO.md`.

## Priority layers

1. **Nest/Postgres data ownership** — throwaway Postgres from real Drizzle
   migrations. Seed at least two users and two résumés. Assert every list/query
   helper filters by `userId`. Ownership guards reject cross-user résumé and
   child-row IDs. Elevated roles do not bypass user ownership unless the path is
   explicitly admin-only.
2. **HTTP and generated-client contracts** — Nest controllers through Supertest
   and real Postgres. Swagger/OpenAPI is the contract; regenerate the web Kubb
   client and run `gen:api:check`. Every mutation that accepts a raw `resumeId`
   or child ID needs a cross-owner denial. Keep success paths narrow: one
   representative create/update/delete per section unless behavior differs.
3. **AI and agentic routes** — unauthenticated and unexpected-origin requests
   are rejected. API-key agentic routes do not grant Firebase session
   permissions. Chat tools are read-only unless a save action has a dedicated
   user-confirmed endpoint. Browser-held OpenRouter keys are never persisted
   server-side or exposed in React Query keys.
4. **Dependency and build gates** — `pnpm check-types`, `pnpm --dir apps/web
   build`, and `pnpm audit --prod` when the registry is reachable.

Keep a small number of end-to-end journeys. Unit and integration tests cover
pure rules; browser tests cover cross-boundary behavior that cannot be checked
without the real app.

## Security regression checklist

- A user cannot list another user's résumés by guessing IDs.
- A user cannot mutate another user's child rows by submitting child IDs.
- `replaceResumeContent` cannot delete child rows unless the résumé belongs to
  the current user.
- Admin or organization roles do not silently widen personal résumé access.

## Test naming

Prefer behavior names over implementation names:

- `does not list another user's resume even when the id is supplied`
- `rejects cross-owner child ids`
- `does not let admin role bypass personal resume ownership`

These names make the threat model visible when a test fails.
