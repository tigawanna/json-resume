import { CareerGraph } from "./CareerGraph";
import { CONTEXT_POINTS, ROLE_SELECTIONS } from "./content";
import { Section, SectionIntro } from "./primitives";

export function LandingContext() {
  return (
    <Section id="how" tone="primary" dataTest="landing-how">
      <div className="px-6 py-16 md:px-12 md:py-24">
        <SectionIntro
          eyebrow="02 — Context changes everything"
          title={
            <>
              Same career. <span className="text-primary">New perspective. Every time.</span>
            </>
          }
        >
          <p>
            A leadership role calls for a different story than a geospatial one. CraVfted reads the
            opportunity, finds the relevant nodes and connections, and assembles the version of your
            history that fits.
          </p>
        </SectionIntro>

        <div className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-2">
          {ROLE_SELECTIONS.map((role) => (
            <article key={role.title} className="border border-border/60 bg-base-100 p-4 md:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-primary">
                  {role.tag}
                </span>
                <span className="font-mono text-[10px] text-muted-foreground">
                  {role.selected.length} nodes in focus
                </span>
              </div>

              <div className="mt-4 border border-border/50 bg-base-100">
                <CareerGraph
                  state="selected"
                  selected={role.selected}
                  label={`Career graph selection for ${role.title}`}
                  className="w-full"
                />
              </div>

              <h3 className="mt-5 font-serif text-2xl tracking-tight text-base-content">
                {role.title}
              </h3>
              <p className="mt-1 text-sm text-muted-foreground">{role.body}</p>

              <div className="mt-4 flex flex-wrap gap-2">
                {role.chips.map((chip) => (
                  <span
                    key={chip}
                    className="border border-primary/30 px-2 py-1 font-mono text-[10px] text-base-content"
                  >
                    {chip}
                  </span>
                ))}
              </div>
            </article>
          ))}
        </div>

        <div className="mt-10 grid grid-cols-1 border-t border-border/50 sm:grid-cols-3">
          {CONTEXT_POINTS.map((point, index) => (
            <article
              key={point.tag}
              className={
                "px-6 py-6 " +
                (index > 0 ? "border-t border-border/50 sm:border-t-0 sm:border-l" : "")
              }
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-primary">
                  {point.tag}
                </span>
                <span className="font-mono text-xs text-muted-foreground">
                  {String(index + 1).padStart(2, "0")}
                </span>
              </div>
              <p className="mt-3 max-w-[34ch] text-sm leading-relaxed text-muted-foreground">
                {point.body}
              </p>
            </article>
          ))}
        </div>
      </div>
    </Section>
  );
}
