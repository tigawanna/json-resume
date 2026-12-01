# Agentic Resume Tooling Handoff

This folder holds shared tool schemas, definitions, view helpers, and browser AI
settings UI. There is no Nest `/api/agentic` or oRPC surface; do not recreate it.

Résumé documents are assembled in browser-local collections and sync as events.
There are no server write tools: a server-side write would bypass the event log.

## Shared files

- `resume-tool-schemas.ts` and the other `*-tool-schemas.ts` files — shared Zod
  contracts; canonical definitions/schemas are also exported from
  `@repo/isomorphic/agentic/`.
- `definitions/` — TanStack AI tool definitions and browser tool context. The
  folder re-exports canonical definitions from `@repo/isomorphic/agentic/definitions/`;
  `tool-context.ts` owns `LocalToolContext`, dashboard context, and handoff types.
- `shared/` — pure view/search/ranking logic: `resume-view.ts`, `job-view.ts`,
  `library-view.ts`, `rank.ts`, `search-page.ts`, and `playbooks.ts`.
- `AiSettingsPanel.tsx`, `AiProviderModal.tsx` — browser AI credential/model UI.
- `../hooks/use-ai-settings.ts` and `src/lib/openrouter/ModelPicker.tsx` — settings
  storage/migration and live OpenRouter model selection.

## TanStack AI layer

- `apps/nest/src/ai/ai.controller.ts` — authenticated, premium/wallet-checked SSE
  endpoints, including `POST /api/ai/event-sourced-resume-tailor`.
- `apps/nest/src/ai/resume-chat.service.ts` — adapter construction and
  `streamEventSourcedResumeAgentChat()` orchestration.
- `src/lib/openrouter/ModelPicker.tsx` — searchable model list fetched live from
  OpenRouter.
- `AiSettingsPanel.tsx` — API-key input, model picker, and storage-type toggle.
- `routes/_dashboard/-ai/-utils/client-tools.ts` — browser implementations for
  local collections; edits sync as events like any other change.
- `routes/_dashboard/resumes/$resumeId/-components/ResumeAiTab/resume-ai-chat-ui.tsx`
  — `createChatUI` rendering. Every tool name needs a widget or type checking fails.

Current résumé tools run against local collections
(`local-resume-tools.ts`, `local-resume-edit-tools.ts`, `local-resume-lifecycle-tools.ts`,
`local-library-tools.ts`, `local-job-tools.ts`). They target the **active résumé**:
it starts as the one open in the editor, and `set_active_resume` moves it through
`use-event-sourced-resume-ai.ts` and the `activeResumeId` prompt field.

- `list_resumes`, `get_resume`, `set_active_resume`
- `search_library`, `rank_library_for_job`, `attach_library_items`
- `update_resume_details`, `set_summary`, `set_experience_bullets`, `set_skills`,
  `set_contacts`, `set_links`, `set_notes`, `reorder_section`, `remove_from_resume`
- `upsert_experience`, `upsert_project`, `upsert_education`, `upsert_talk` (with an
  `id`, edit the shared library item so every using résumé sees the change)
- `replace_resume_document` (needs approval)
- `clone_resume`, `create_resume`, `tailor_resume_for_job` (each makes the new
  résumé active), `rank_resumes_for_job`
- `open_resume` (navigates after the reply and carries the conversation)
- `list_jobs`, `get_job`, `save_job`, `update_job`, `attach_job` (`jobId: null` detaches)
- `get_playbook` (tool order for `edit_resume`, `pasted_job`, `tailored_copy`,
  `fill_from_library`, `import_resume`)
- `undo_last_ai_change` (reverts the last write call; repeat to step further back)
- `wrap_up` (closing summary with created/edited/source résumé links)

Rare tools are `lazy: true`; the model discovers their schemas on demand.
`get_playbook` stays client-only because its steps name browser write tools.
`needsApproval: true` pauses the run and renders Approve/Deny inline. The route
forwards `resume`, `threadId`, `runId`, and `parentRunId` so interrupted runs resume.

Undo: every write tool runs through `journaled()` in `client-tools.ts`, recording
the outbox `localSeq` range on `LocalToolContext.changes`. The event hook allocates
the first `localSeq` synchronously, so a call owns transactions starting in its
range. `revertOwnEvents` in `event-history.ts` restores touched rows as new events;
rows changed again by the user or another device are skipped and reported.

The page bubble (`page-assistant-packs.ts`) is a separate assistant without résumé
write tools. Pages send `query_collection` and `mutate_collection` plus six
experience-bullet tools where a workflow exists. `mutate_collection` needs approval
and cannot touch `resume`, `settings`, or `resumeExperienceBullet`.
`search_conversations` reads other browser bubble threads.

The prompt names only the active résumé's job id/label; the model calls `get_job`
for posting text. `list_jobs`, `get_job`, and `rank_resumes_for_job` also have Nest
implementations sharing the same view/scorer helpers.

The composer stays enabled while a reply streams. `useChat` queues the next send
and delivers it after client-tool rounds finish. Pending prompts render under the
transcript. Cancel drops one; **Send now** dequeues it and interrupts the current
reply so that text becomes the next request.

### Hosted AI provider-key architecture

These browser-supplied OpenRouter credentials are separate from disabled external
agentic API keys. No provider key is persisted on the server:

```text
Browser (AiSettingsPanel)
  → localStorage / sessionStorage (key + model)
  → useAiSettings hook
  → useChat body { apiKey, model }
  → Nest /api/ai/event-sourced-resume-tailor
  → streamEventSourcedResumeAgentChat → buildTextAdapter
  → OpenRouter API
```

Storage preference (`local` vs `session`) stays in `localStorage`; credentials live
in the selected storage. Relevant files are `src/types/ai-settings.ts`,
`src/hooks/use-ai-settings.ts`, and `AiSettingsPanel.tsx`.

### Switching models

The picker lists models OpenRouter currently serves, with free-only and
cheapest-first filters. The chosen id is passed verbatim, so new models need no
code change.

Assistant ground rules:

1. Edit the active résumé with granular tools; copy only when asked.
2. Reuse library material before writing new content.
3. Never invent work history or metrics.
4. Whole-résumé rewrites need approval, and the last change can be undone.

## Important constraints

- Keep Nest agentic services server-only; do not import them into client components.
- Do not add server write tools that bypass the event log.
- Do not add `useMemo` or `useCallback`; this repo uses React Compiler.
- Do not cast to `any`; solve third-party types with concrete types or ask first.
- Catch errors as `unknown`.
- Do not hand-edit SQL migrations; use Drizzle schema and commands.
- Prefer efficient selected-column Drizzle queries for tool search.
- Keep tool outputs structured and stable; agents depend on field names.

## Future tool ideas

- `diff_resume_documents`
- `search_library` sections for certifications, volunteering, and languages

Keep model calls out of deterministic `*-tools.server.ts`/agentic service files
unless a tool is explicitly AI-powered.
