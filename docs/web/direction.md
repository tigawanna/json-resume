# Web product direction

CraVfted is a JSON-first résumé workbench. Dashboard list chrome is the
`paginated-list-pattern` skill. Maps that stay next to code:
`apps/web/src/features/agentic-tools/README.md`,
`apps/web/src/modules/sync/README.md`, `apps/web/e2e/TODO.md`. Event sync is
[event log](../event-log.md).

## Product

Developers and job-seekers keep a résumé as structured JSON, tailor it against
job descriptions with an LLM, and export a repeatable PDF. They work in a
dashboard of sections (experience, skills, projects), often late at night.

Purpose: owned JSON you can edit by hand or with any assistant, remix across
versions, and export with the same layout. Success is a résumé you can change
without fighting a document.

Brand: structured, dry, a little geometric. Forest green and folded-document
mark. Tool-first, not marketing-first. Avoid generic DaisyUI alert cards, SaaS
cream dashboards, and loud error pages.

Principles: the JSON is source of truth and the UI is a workbench around it;
familiar product patterns; brand green for selection and primary action only;
errors calm and recoverable, with real details in development. WCAG AA on body
text, honor `prefers-reduced-motion`, keyboard-reachable error and empty
states.

## Landing

Public marketing lives in `apps/web/src/routes/-components/landing/`. Copy is
`content.ts`; composition is `LandingPage.tsx`. Reuse those primitives before
adding another marketing surface.

Message: one career, a thousand ways to tell it — a connected career graph, not
six flat documents. Recurring phrase: _Same career. New perspective. Every
time._ Claim as present: local-first editing, JSON portability,
bring-your-own-key, reversible event history, ATS-friendly PDF. Hosted sync
and team features stay future/waitlist until they ship.

Layout: `mx-auto w-full max-w-360 border-x border-border/50`; sections
`py-16 md:py-24` with optional `bg-primary/[0.04]` bands; 12-column 5/7
text/figure on desktop, stacked below `lg`. DM Serif Display for headlines;
mono for eyebrows, captions, metrics, tags. Body near `42ch–46ch`. Short
headings with one primary-colored phrase. Anchors use `scroll-mt-14`.

Figures: `FigurePanel` / `FigureSplit` in `landing/primitives.tsx`. Hairline
5:4 figures, `max-w-md` below `lg`. Motion from pointer/focus, not decorative
float. Label everything. Under `prefers-reduced-motion`, show the completed
scripted preview instead of timers.

Scripted preview: landing-sized demo data only — do not import the dashboard
harness. Render the effect of each tool call. Same ordered steps for animation
and static output. `IntersectionObserver` starts/stops the loop; hold the
completed pass before replay. Chat scrolling stays inside the panel.

`styles.css` currently clears dark-mode borders globally. Landing restores them
inside `.landing`; accent lines use ring or inset shadow. Do not extract figure
primitives until a second surface needs them.

## Editor

Section choices live in `resume.layout`. Link rows are not the source of truth.
E2E coverage for reordering, reload, clone/delete, prompt import, and sync is
listed in `apps/web/e2e/TODO.md`.

## Assistants

One tool layer in `apps/web/src/features/agentic-tools/`. Two surfaces:

| Surface        | Where                                                          | Role                                           |
| -------------- | -------------------------------------------------------------- | ---------------------------------------------- |
| Résumé AI tab  | `routes/_dashboard/resumes/$resumeId/-components/ResumeAiTab/` | Edit the open résumé                           |
| Page assistant | Sparkles dock/sheet on dashboard routes                        | Route-scoped help; not on the editor or `/dev` |

Editor chat queues prompts FIFO while a reply streams; queued prompts can be
cancelled or sent immediately. Composer: markdown, slash commands, section
tags, résumé mentions, local-library attachments. Client tools read and write
TanStack DB; server copies are read-only. Live preview follows the active
résumé, shows a JSON diff, and is a bottom sheet below `lg`. Nest logs
requested routing, model, thread/run IDs, usage, and cost. Provider keys are
forwarded per request and not stored.

Page assistant conversations persist per route (New, History, search, bounded
excerpts). Registry: `routes/_dashboard/-ai/-utils/page-context.ts`. Shared
collection tools are allowlisted; writes need approval. Document/layout tools
stay editor-only; admin/settings use the read-only pack. Expanding the dock
does not navigate. The page assistant drops sends while busy; FIFO is
editor-tab only.

Acceptance: bubble on dashboard, list, and detail routes; not on the résumé
editor or `/dev`. Expand/collapse keeps messages and the URL. Return to a
route restores its newest conversation. New vs History as named. Cross-thread
questions use `search_conversations`. Approved mutations sync as events;
denied ones leave data unchanged. Experience tools reject IDs outside the open
group.
