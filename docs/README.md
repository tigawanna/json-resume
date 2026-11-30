# Knowledgebase

Active documentation is grouped by concern. Start with
[architecture](architecture.md) for the system map, then use the package guides
for implementation work. Files under `do-not-reference/` are historical only.

## Current architecture and policy

- [Architecture](architecture.md) — repository layout, runtime topology, data
  ownership, and deployment shape.
- [Testing](testing.md) — commands, PGBoxDB, environment variables, and database
  safety rules.
- [Testing strategy](testing-strategy.md) — ownership, contract, AI, and security
  invariants.
- [Product vision](vision.md) — problem, JSON-first workflow, and non-goals.
- [Event sync](event-sync.md) — local-first/outbox model, managed transport,
  projection, and compaction status.
- [Event-log-only launch](event-log-only-deployment.md) — launch topology,
  feature matrix, cost guardrails, and rollback.

## Active migration and target topology

- [Firebase Auth + GCP migration](firebase-auth-gcp-migration.md) — cross-repo
  auth, entitlement, gateway, and deployment plan.
- [Firebase Auth setup (web)](web/firebase-auth-setup.md) — dev emulator and
  production Console/env configuration for Email/Password, Google and GitHub.
- [Firebase Analytics (web)](web/firebase-analytics.md) — GA4 page views, user
  identity, and the production-only enable flag.
- **[Firebase Hosting (web)](web/firebase-hosting.md) — required production
  rewrite rules, SPA shell, and verified emulator deploy behavior.** Read this
  before any web deploy; pointing the fallback at `/index.html` breaks all SPA
  routes with React hydration errors.
- [Cloud Run staging](nestjs/cloud-run-staging.md) — implemented Pulumi topology,
  local Floci smoke path, and pending staging/production gates.

## NestJS

- [Auth, waitlist, credits, and sync](nestjs/auth-waitlist-credits.md) — current
  Firebase-only runtime, entitlement policy, and remaining hardening.
- [Admin API](nestjs/admin.md) — admin endpoints, Postgres table browser, event
  maintenance, and audit logging.
- [Firebase admin user management](nestjs/firebase-admin-user-management-plan.md)
  — identity mapping, claims, bans, entitlements, and admin hardening.
- [Projection compatibility mode](nestjs/projection.md) — SQL harvester,
  workers, failure outbox, and repair.
- [Event-log compaction](nestjs/event-log-compaction.md) — squash safety,
  checkpoints, locks, and Cloud Run Job operation.

## Web and frontend

- [Product requirements](web/product.md) — users, purpose, brand, and design
  principles.
- [Paginated list pattern](web/paginated-list-pattern/README.md) — page-number
  search, TanStack Router/Query/DB, scaffolds, and list states.
- [Landing design system](web/design-system.md) — layout, type, figures, motion,
  dark-mode borders, and verification.
- [Landing content](web/landing-page.md) — current message and copy/policy
  follow-ups.
- [Résumé editor](web/resume-editor.md) — layout model and remaining editor QA.
- [Résumé AI chat](web/ai-chat.md) — current chat behavior and remaining work.
- [Dashboard page assistant](web/page-assistant.md) — route context,
  conversations, tools, and acceptance matrix.
- [Promo video](video.md) — render and edit the marketing promo.

## Code-local references

These stay next to the code they describe:

- [Nest README](../apps/nest/README.md)
- [Agentic tools implementation map](../apps/web/src/features/agentic-tools/README.md)
- [Sync module map](../apps/web/src/modules/sync/README.md)
- [Playwright suite policy](../apps/web/e2e/TODO.md)
- [PGBoxDB skill](../.agents/skills/pgboxdb/SKILL.md)
- [GCP Pulumi](../apps/gcp/README.md) — Cloud Run, API Gateway, compaction,
  budgets, and the spend guard

## Archive

- [Do not reference](do-not-reference/README.md) — provenance and reasons for
  quarantined documents. Never use it for current implementation decisions.
