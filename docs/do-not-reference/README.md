# Do not reference

> **ARCHIVED — DO NOT USE FOR CURRENT WORK.** Everything in this directory is
> retained only for historical context. It is not relevant to the Firebase Auth
>
> - Google Cloud migration or the current build/run path. Do not follow its
>   architecture, commands, environment variables, dependencies, or rollout advice.
>   Use the root `AGENTS.md`, `docs/firebase.md`, and `docs/deployment.md` instead.

## Archive rules

- Files here are intentionally excluded from implementation guidance.
- Do not link active work to an archived file as instructions.
- Restore or rewrite a document only after reviewing it against current code and
  the active migration plan; never remove the warning first.
- Subdirectories preserve provenance; this index records original locations.

## Quarantined documents

| Original path                                                                                     | Reason                                                   |
| ------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `docs/web/firebase-auth-setup.md`                                                                 | Merged into `docs/firebase.md`.                          |
| `docs/web/firebase-analytics.md`                                                                  | Merged into `docs/firebase.md`.                          |
| `docs/web/firebase-hosting.md`                                                                    | Merged into `docs/firebase.md` + `docs/deployment.md`.   |
| `docs/web/product.md`                                                                             | Purged; content in `docs/web/direction.md`.              |
| `docs/web/design-system.md`                                                                       | Purged; content in `docs/web/direction.md`.              |
| `docs/web/landing-page.md`                                                                        | Purged; content in `docs/web/direction.md`.              |
| `docs/web/resume-editor.md`                                                                       | Purged; content in `docs/web/direction.md`.              |
| `docs/web/ai-chat.md`                                                                             | Purged; content in `docs/web/direction.md`.              |
| `docs/web/page-assistant.md`                                                                      | Purged; content in `docs/web/direction.md`.              |
| `docs/web/paginated-list-pattern/`                                                                | Purged; skill `.agents/skills/paginated-list-pattern`.   |
| `docs/video.md`                                                                                   | Purged; skill `.agents/skills/promo-video`.              |
| `docs/testing.md`                                                                                 | Purged; skill `.agents/skills/testing`.                  |
| `docs/testing-strategy.md`                                                                        | Purged; skill `.agents/skills/testing-strategy`.         |
| `docs/firebase-auth-gcp-migration.md`                                                             | Merged into `docs/firebase.md` + `docs/deployment.md`.   |
| `docs/nestjs/cloud-run-staging.md`                                                                | Merged into `docs/deployment.md`.                        |
| `docs/event-log-only-deployment.md`                                                               | Merged into `docs/deployment.md`.                        |
| `docs/nestjs/event-log-compaction.md`                                                             | Purged; content in `docs/event-log.md`.                  |
| `docs/nestjs/event-log-compaction-payload-discovery.md`                                           | Purged; content in `docs/event-log.md`.                  |
| `docs/nestjs/projection.md`                                                                       | Purged; content in `docs/event-log.md`.                  |
| `docs/event-sync.md`                                                                              | Purged; content in `docs/event-log.md`.                  |
| `docs/nestjs/firebase-admin-user-management-plan.md`                                              | Summarized in `docs/firebase.md` (server identity).      |
| `docs/backend-production-readiness.md`                                                            | Dated one-off audit with stale counts and release steps. |
| `docs/cloudflare-edge-neon-game-plan.md`                                                          | Superseded Cloudflare/D1/Neon execution roadmap.         |
| `docs/cloudflare-edge-neon-plan.md`                                                               | Accepted target that conflicts with Firebase/GCP.        |
| `docs/cloudflare-premium-runtime.md`                                                              | Undeployed Cloudflare Durable Object design.             |
| `apps/web/docs/debigging/chat-performance-postmortem.md`                                          | Dated incident data, not an operating guide.             |
| `apps/web/docs/debigging/debugging-react-perfomance-issues.md`                                    | Obsolete anecdote with no current procedure.             |
| `infra/experimental-aws-cdk/README.md` remains with its package because it still documents legacy |
| code, but it carries a legacy-only warning and is not GCP migration guidance.                     |
