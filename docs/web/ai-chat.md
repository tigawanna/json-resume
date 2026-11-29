# Résumé AI chat

The editor chat lives under
`apps/web/src/routes/_dashboard/resumes/$resumeId/-components/ResumeAiTab/`.
Tool definitions remain in `apps/web/src/features/agentic-tools/`.

## Current behavior

- Prompts queue FIFO while a reply streams; queued prompts can be cancelled or
  sent immediately.
- The composer supports markdown, slash commands, section tags, résumé mentions,
  and attachments from the local library.
- Client tools read and write local TanStack DB collections; server tool copies
  are read-only.
- The live preview follows the active résumé, shows a JSON diff, and opens as a
  bottom sheet below `lg`.
- Nest logs requested routing, model, thread/run IDs, usage, and cost. Provider
  keys are forwarded per request and are not persisted server-side.

## Remaining work

- [ ] Trim code-highlighting languages to the supported set and measure bundle
      impact.
- [ ] Add bare-URL autolinking or document the Markdown link requirement.
- [ ] Add file/image upload support once the chat API accepts those parts.
- [ ] Add response rating tied to a request/run ID.
- [ ] Log the actual serving provider alongside the requested routing and run ID.
- [ ] Browser-check markdown fixtures in both themes and inside the user bubble.
- [ ] Browser-check composer keyboard behavior and dark-theme chips/popovers.
- [ ] Verify the Changes tab with a real tool-producing reply.
- [ ] Decide whether certifications, volunteers, and languages belong in library
      search and the attach picker.
- [ ] Consider highlighting the section changed by the latest tool call.

## Related guides

- [Résumé editor](resume-editor.md)
- [Page assistant](page-assistant.md)
- [Agentic tool implementation map](../../apps/web/src/features/agentic-tools/README.md)
