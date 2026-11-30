import { CareerGraph } from "./CareerGraph";
import { BRAND, GRAPH_NODE_TYPES, GRAPH_POINTS } from "./content";
import { FigureSplit, SectionIntro } from "./primitives";

export function LandingGraph() {
  return (
    <FigureSplit
      id="career-graph"
      figure={CareerGraph}
      label="An interconnected map of roles, projects, skills and accomplishments"
      captionLabel="fig. 03 — career graph"
      intensity={0.6}
    >
      <SectionIntro
        eyebrow="01 — The career graph"
        title={
          <>
            Your career is <span className="text-primary">more than a résumé.</span>
          </>
        }
      >
        <p>
          Every project, technology, decision and accomplishment connects to something else. {BRAND}{" "}
          holds them as one body of experience — not a flat list — so the right parts can come
          forward when they matter.
        </p>
      </SectionIntro>

      <div className="mt-8 flex flex-wrap gap-2">
        {GRAPH_NODE_TYPES.map((type) => (
          <span
            key={type}
            className="border border-border/60 px-2.5 py-1 font-mono text-[10px] tracking-wide text-muted-foreground"
          >
            {type}
          </span>
        ))}
      </div>

      <div className="mt-8 grid grid-cols-1 gap-x-8 gap-y-6 sm:grid-cols-2">
        {GRAPH_POINTS.map((point, index) => (
          <div key={point.title} className="border-t border-border/60 pt-4">
            <div className="flex items-baseline gap-3">
              <span className="font-mono text-[10px] text-primary">
                {String(index + 1).padStart(2, "0")}
              </span>
              <h3 className="text-sm font-medium text-base-content">{point.title}</h3>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{point.body}</p>
          </div>
        ))}
      </div>
    </FigureSplit>
  );
}
