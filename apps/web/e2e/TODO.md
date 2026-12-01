# Playwright E2E Testing Policy

See [`.agents/skills/testing/SKILL.md`](../../../.agents/skills/testing/SKILL.md) for database setup and environment variables.

## Coverage model

Keep a small set of user-journey specs. Do not add one spec per route or duplicate standalone
CRUD coverage when the same behavior is already exercised through a canonical workflow.

Retained specs:

- `resume-editor.spec.ts` — editor changes, Preview/Edit round-trip, ordering, reload, and raw JSON.
- `resume-editor-sync.spec.ts` — browser edits reach the sync server and local outbox.
- `resume-reuse.spec.ts` — an existing experience is reused without duplicating its library row.
- `resumes-list.spec.ts` — list, clone, and delete journey.
- `resume-prompt-import.spec.ts` — Prompt import, review, and persisted résumé data.
- `repos.spec.ts` — mocked GitHub search, filtering, save, and unsave.

## Smoke policy

Only `resume-editor.spec.ts` and `resume-editor-sync.spec.ts` carry `@smoke`. Clone/delete and
GitHub repository coverage belong to the full suite.

```bash
pnpm --dir apps/web test:e2e:smoke
```

Smoke global setup warms `/resumes` only, and Playwright does not start the mock GitHub server.
Full-suite setup warms `/resumes` and `/repos` and starts the mock GitHub server.

## Authoring rules

- Use `signUp` and `createAndOpenResume` instead of duplicating authentication or résumé setup.
- Local writes are optimistic. Call `waitForLocalWrites` or `reloadAfterLocalWrites` before a
  reload or navigation that must observe persisted data.
- Prefer assertions against user-visible behavior. Use raw JSON assertions for serialized or
  cross-section persistence contracts, not as a substitute for interaction coverage.
- Keep route-specific locators and form steps in the journey that owns them.
- Use the `account` fixture and sync helpers for server/browser synchronization assertions.
- Extend an existing canonical journey before introducing another spec.

## Validation

List discovered tests without starting the browser suite:

```bash
pnpm --dir apps/web exec playwright test --list
```
