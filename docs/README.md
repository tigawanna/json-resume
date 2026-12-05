# Knowledgebase

Active documentation is grouped by concern. Start with
[architecture](architecture.md) for the system map, then use the package guides
for implementation work. Files under `do-not-reference/` are historical only.

## Current architecture and policy

- [Architecture](architecture.md) — local-first event log, Firebase Auth +
  Gateway, Cloud Run, and scale bets.
- **[Event log](event-log.md)** — local-first outbox, managed sync, `sync_event`,
  locks, compaction, projection.
- **[Firebase](firebase.md)** — Auth, emulator, Console, client session,
  claims, Analytics, Hosting rewrites.
- **[Deployment](deployment.md)** — Nest `.env` and Postgres, GCP/Pulumi,
  Gateway URL into `VITE_NEST_API_URL`, Hosting, GitHub Actions secrets.
- **[CI](ci.md)** — Workload Identity, Alchemy `admin` profile,
  `pnpm gcp:github`, and the Alchemy GCP workflow (step-by-step, with
  the error that belongs next to each command).
- **[First GCP apply checklist](gcp-first-apply.md)** — checkboxes before and
  after the first `pulumi up`.

## NestJS

- [Auth, waitlist, credits, and sync](nestjs/auth-waitlist-credits.md) — current
  Firebase-only runtime, entitlement policy, and remaining hardening.
- [Admin API](nestjs/admin.md) — admin endpoints, Postgres table browser, event
  maintenance, and audit logging.

## Web and frontend

- [Web product direction](web/direction.md) — users, brand, landing, editor,
  and assistants.

## Code-local references

These stay next to the code they describe:

- [Nest README](../apps/nest/README.md)
- [Agentic tools implementation map](../apps/web/src/features/agentic-tools/README.md)
- [Sync module map](../apps/web/src/modules/sync/README.md)
- [Playwright suite policy](../apps/web/e2e/TODO.md)
- [Testing skill](../.agents/skills/testing/SKILL.md)
- [Testing strategy skill](../.agents/skills/testing-strategy/SKILL.md)
- [PGBoxDB skill](../.agents/skills/pgboxdb/SKILL.md)
- [Production GCP (Alchemy)](../infra/gcp/README.md) — Cloud Run, API Gateway,
  compaction, budgets, spend guard
- [GCP Pulumi experiment](../infra/experimental-gcp-pulumi/README.md) — unused
  Pulumi sketch of the same topology
- [AWS CDK experiment](../infra/experimental-aws-cdk/README.md) — unused CDK sketch
  for the legacy Hono API

## Archive

- [Do not reference](do-not-reference/README.md) — provenance and reasons for
  quarantined documents. Never use it for current implementation decisions.
