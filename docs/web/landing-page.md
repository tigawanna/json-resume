# Landing page content and rollout

Current copy is centralized in
`apps/web/src/routes/-components/landing/content.ts`; section composition is in
`LandingPage.tsx`. The product name is **CraVfted**.

## Current message

- The résumé is reusable structured data, not a document.
- Write once, tailor for a posting, inspect the diff, and export a deterministic
  PDF.
- Local-first editing, JSON portability, bring-your-own-key, and reversible
  event history are the core differentiators.
- Sync, team features, and premium ideas must be described as future/waitlist
  until they are actually available.

## Open copy and policy work

- [ ] Reconcile the "small usage credit" promise with launch mode, where credits
      are disabled.
- [ ] Add legal copy explaining that credits have no cash value and monthly
      grants expire before credits are re-enabled.
- [ ] Remove the duplicated period in the pricing FAQ answer.
- [ ] Trim repeated source-of-truth/library claims across hero, problem,
      platform, catalog, proof, and FAQ.
- [ ] Keep hosted sync/team claims explicitly future-facing.
- [ ] Confirm final branding and metadata before the next public release.

## Design and verification

Follow the [landing design system](design-system.md). OG metadata is already
implemented; the remaining work is interaction, accessibility, performance, and
low-end mobile verification.
