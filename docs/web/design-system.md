# Landing and marketing design system

The public landing page is composed in
`apps/web/src/routes/-components/landing/LandingPage.tsx`. Reuse its primitives and
visual rhythm before introducing a new marketing surface.

## Layout and type

- One container rhythm: `mx-auto w-full max-w-360 border-x border-border/50`.
- Sections use `py-16 md:py-24` and optional `bg-primary/[0.04]` bands.
- Desktop splits use a 12-column grid with 5/7 text/figure columns; below `lg`,
  stack to one column.
- Display type is DM Serif Display; eyebrows, captions, metrics, and tags are
  mono. Body copy stays within roughly `42ch–46ch`.
- Keep headings short and give each heading one primary-colored phrase.
- Anchor targets need `scroll-mt-14` so the 56px sticky nav does not cover them.

## Figures and motion

- `FigurePanel` and `FigureSplit` in `landing/primitives.tsx` own the panel,
  caption, responsive cap, and figure props.
- Hairline figures use the shared shadcn token wrapper. Keep figures at 5:4 and
  cap them at `max-w-md` below `lg`.
- Motion comes from figures responding to pointer/focus, not decorative float or
  ripple effects. Always provide an accessible label.
- Respect `prefers-reduced-motion`; render the completed scripted preview instead
  of running timers.

## Dark-mode borders

`apps/web/src/styles.css` currently clears dark-mode borders globally with
`!important`. The landing restores neutral borders only inside `.landing`; accent
lines use ring or inset shadow so they survive the reset.

Long-term cleanup: scope or remove the global reset, then delete the `.landing`
workaround.

## Scripted product preview

- Keep demo data in a landing-sized script; do not import the dashboard dev
  harness or its database/viewer dependencies.
- Render the effect of each tool call, not only its name.
- Drive animation and static rendering from the same ordered steps.
- Start/stop the loop with `IntersectionObserver`; hold the completed pass before
  replaying. Keep chat scrolling inside the panel.

## Verification

- Check 1440px, 1000px, and 390px for overflow, figure height, nav offsets, and
  mobile menu behavior.
- Verify theme toggle, FAQ, anchors, console errors, and reduced-motion output.
- Add landing E2E coverage and record Lighthouse accessibility/SEO results.
- Measure the scripted preview on a low-end mobile profile before keeping its
  loop enabled.

## Open work

- [ ] Add pause control and stop the preview after prolonged tab hiding.
- [ ] Add reduced-motion and landing interaction checks to browser verification.
- [ ] Record Lighthouse and low-end mobile measurements.
- [ ] Remove the global dark-border reset and landing-specific workaround.
- [ ] Extract shared figure primitives only when a second surface needs them.
