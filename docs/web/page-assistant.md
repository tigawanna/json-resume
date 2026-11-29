# Dashboard page assistant

The page assistant is the Sparkles dock/sheet available across dashboard routes.
It is separate from the résumé editor AI tab.

## Current behavior

- Per-route conversations persist locally with New, History, search, and bounded
  excerpts from other conversations.
- The page registry supplies route labels, suggestions, focus rows, and tool
  packs in `routes/_dashboard/-ai/-utils/page-context.ts`.
- Shared collection tools are allowlisted and writes require approval.
- The résumé document/layout remains editor-only; admin/settings routes use the
  read-only pack.
- Expanding the dock keeps the same mounted chat and does not navigate.

## Remaining work

- [ ] Add a route-file coverage test that fails when a dashboard route has no
      registry entry or explicit fallback.
- [ ] Add a browser journey for the assistant acceptance matrix: route-specific
      threads, history switching, approvals, and cross-conversation search.
- [ ] Decide whether the dashboard assistant should adopt FIFO queueing now that
      the underlying client supports it; it currently drops sends while busy.
- [ ] Recheck tool approvals and collection restrictions when adding a route or
      collection.

## Browser acceptance matrix

- Bubble appears on dashboard, list, and detail routes; not on the résumé editor
  or `/dev`.
- Expand/collapse preserves messages and leaves the URL unchanged.
- Navigating away and back restores the newest conversation for that route.
- New creates a separate conversation; History can load an older one in place.
- Cross-conversation questions use `search_conversations` instead of inventing
  prior context.
- Approved local mutations sync as events; denied mutations leave data unchanged.
- Experience tools reject IDs outside the open group.

## Related guides

- [Résumé AI chat](ai-chat.md)
- [Agentic tool implementation map](../../apps/web/src/features/agentic-tools/README.md)
