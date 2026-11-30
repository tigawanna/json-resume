import type { CSSProperties } from "react";

import { cn } from "@/lib/utils";

const NODES = {
  role: { label: "ROLE", x: 90, y: 215, r: 27 },
  project: { label: "PROJECT", x: 185, y: 130, r: 34 },
  skill: { label: "SKILL", x: 280, y: 170, r: 25 },
  impact: { label: "IMPACT", x: 390, y: 95, r: 22 },
  team: { label: "TEAM", x: 210, y: 280, r: 29 },
  build: { label: "BUILD", x: 325, y: 315, r: 32 },
  tool: { label: "TOOL", x: 420, y: 235, r: 25 },
  decision: { label: "DECISION", x: 130, y: 335, r: 16 },
} as const;

export type NodeKey = keyof typeof NODES;

const EDGES: ReadonlyArray<readonly [NodeKey, NodeKey]> = [
  ["role", "project"],
  ["project", "skill"],
  ["skill", "impact"],
  ["project", "team"],
  ["team", "build"],
  ["skill", "build"],
  ["build", "tool"],
  ["impact", "tool"],
  ["role", "decision"],
  ["decision", "team"],
  ["skill", "tool"],
  ["project", "build"],
];

type CareerGraphProps = {
  state?: "full" | "selected";
  selected?: readonly NodeKey[];
  label?: string;
  className?: string;
  style?: CSSProperties;
  intensity?: number;
  play?: boolean;
  theme?: "auto" | "light" | "dark";
  onRead?: (text: string) => void;
};

export function CareerGraph({
  state = "full",
  selected = [],
  label = "An interconnected map of career experiences",
  className,
}: CareerGraphProps) {
  const focus = new Set<NodeKey>(selected);
  const isSelection = state === "selected";

  return (
    <svg viewBox="0 0 520 420" role="img" aria-label={label} className={className}>
      <g fill="none" strokeWidth="1.2">
        {EDGES.map(([from, to]) => {
          const lit = !isSelection || (focus.has(from) && focus.has(to));
          return (
            <line
              key={`${from}-${to}`}
              x1={NODES[from].x}
              y1={NODES[from].y}
              x2={NODES[to].x}
              y2={NODES[to].y}
              className={lit ? "stroke-primary/60" : "stroke-primary/15"}
            />
          );
        })}
      </g>

      <g>
        {Object.entries(NODES).map(([key, node]) => {
          const hot = isSelection ? focus.has(key as NodeKey) : node.r > 30;
          const dim = isSelection && !hot;
          return (
            <g key={key} className={dim ? "opacity-30" : undefined}>
              <circle
                cx={node.x}
                cy={node.y}
                r={node.r}
                strokeWidth="1.5"
                className={
                  hot
                    ? "fill-primary stroke-primary motion-safe:animate-pulse"
                    : "fill-base-100 stroke-primary/70"
                }
              />
              <text
                x={node.x}
                y={node.y + 3}
                textAnchor="middle"
                className={cn(
                  "font-mono text-[9px] tracking-wider",
                  hot ? "fill-primary-content" : "fill-base-content",
                )}
              >
                {node.label}
              </text>
            </g>
          );
        })}
      </g>
    </svg>
  );
}
