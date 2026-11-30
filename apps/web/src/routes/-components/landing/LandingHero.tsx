import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";

import { BRAND, HERO_STEPS } from "./content";
import { CareerGraph } from "./CareerGraph";
import { Section } from "./primitives";

export function LandingHero() {
  return (
    <Section className="relative overflow-hidden" dataTest="landing-hero">
      <div className="relative">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 flex items-center justify-end"
        >
          <CareerGraph className="w-[min(40rem,92%)] opacity-25 mask-[linear-gradient(90deg,transparent,black_28%)] xl:opacity-45" />
        </div>

        <div className="relative z-10 flex flex-col justify-center gap-8 px-6 pt-16 pb-12 md:px-12 md:pt-24 lg:max-w-184 lg:pt-12 lg:pb-12">
          <p className="font-mono text-[11px] uppercase tracking-[0.25em] text-primary">
            A different way to work with your experience
          </p>

          <h1 className="max-w-[16ch] font-serif text-6xl leading-[0.9] font-medium tracking-tight text-base-content md:text-7xl">
            One career.
            <br />
            <span className="text-primary">A thousand ways</span>
            <br />
            to tell it.
          </h1>

          <p className="max-w-[50ch] text-pretty text-lg leading-relaxed text-muted-foreground md:text-xl">
            Your experience is a network of skills, projects, decisions and accomplishments. {BRAND}{" "}
            understands how they connect, finds the parts that matter for each opportunity, and
            brings them together into a story that fits. Every application builds on what came
            before.
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              to="/dashboard"
              className="group flex items-center gap-2 bg-primary px-6 py-3 font-mono text-sm font-medium text-primary-content transition-opacity hover:opacity-90 active:scale-[0.98]"
            >
              Open the editor
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
            </Link>
            <a
              href="#how"
              className="border border-border/60 px-6 py-3 font-mono text-sm text-base-content transition-colors hover:border-primary/40 hover:text-primary"
            >
              See how it works
            </a>
          </div>

          <p className="font-mono text-[11px] text-muted-foreground">
            Free for developers · ATS-friendly PDF · MIT licensed · No account required
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 divide-y divide-border/50 border-t border-border/50 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        {HERO_STEPS.map((item) => (
          <div key={item.step} className="flex items-baseline gap-3 px-5 py-4 md:px-6">
            <span className="font-mono text-xs text-primary">{item.step}</span>
            <span className="font-mono text-[11px] uppercase tracking-[0.15em] text-base-content">
              {item.title}
            </span>
          </div>
        ))}
      </div>
    </Section>
  );
}
