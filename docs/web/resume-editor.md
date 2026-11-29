# Résumé editor and layout

The editor keeps résumé section choices in `resume.layout`; link rows are no
longer the source of truth. Existing E2E covers experience reordering, reload,
clone/delete, prompt import, and sync.

## Remaining verification

- [ ] Reload through a reset/rebuild and confirm the pulled layout is stable.
- [ ] Pick bullets within an experience and skills within a skill group.
- [ ] Delete a library bullet used by two résumés and confirm both layouts drop
      it without breaking either résumé.
- [ ] Compare a migrated résumé's PDF/layout with its pre-migration result.
- [ ] Exercise device squash with real synced events.

## AI editor follow-ups

- [ ] Browser-check the Changes tab with a real tool-producing reply.
- [ ] Consider highlighting the section changed by the latest tool call.
- [ ] Keep composer/markdown QA in the [AI chat guide](ai-chat.md).

## Related guides

- [Testing strategy](../testing-strategy.md)
- [Event sync](../event-sync.md)
- [Playwright suite policy](../../apps/web/e2e/TODO.md)
