import { useEffect, useRef, useState, type CSSProperties } from "react";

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

type NodeKey = keyof typeof NODES;

const ALL_NODES = Object.keys(NODES) as NodeKey[];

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

const NODE_STROKE = 2.5;

const edgeKey = (a: NodeKey, b: NodeKey) => [a, b].sort().join("-");

function edgeEnds({ from, to }: { from: (typeof NODES)[NodeKey]; to: (typeof NODES)[NodeKey] }) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy);
  const ux = dx / dist;
  const uy = dy / dist;
  const fromClear = from.r + NODE_STROKE;
  const toClear = to.r + NODE_STROKE;
  return {
    x1: from.x + ux * fromClear,
    y1: from.y + uy * fromClear,
    x2: to.x - ux * toClear,
    y2: to.y - uy * toClear,
  };
}

const NEIGHBORS = {} as Record<NodeKey, NodeKey[]>;
for (const node of ALL_NODES) NEIGHBORS[node] = [];
for (const [a, b] of EDGES) {
  NEIGHBORS[a].push(b);
  NEIGHBORS[b].push(a);
}

type CareerGraphProps = {
  label?: string;
  className?: string;
  style?: CSSProperties;
  intensity?: number;
  play?: boolean;
  theme?: "auto" | "light" | "dark";
  onRead?: (text: string) => void;
};

export function CareerGraph({
  label = "An interconnected map of career experiences",
  className,
  play = true,
}: CareerGraphProps) {
  const start = ALL_NODES[0];
  const [active, setActive] = useState<NodeKey>(start);
  const [previous, setPrevious] = useState<NodeKey | null>(null);
  const current = useRef<NodeKey>(start);

  useEffect(() => {
    if (!play) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (motion.matches) return;

    let timer = 0;
    const run = () => {
      timer = window.setInterval(() => {
        if (document.hidden) return;
        const linked = NEIGHBORS[current.current];
        const next = linked[Math.floor(Math.random() * linked.length)];
        setPrevious(current.current);
        current.current = next;
        setActive(next);
      }, 1100);
    };
    const onChange = () => {
      window.clearInterval(timer);
      if (!motion.matches) run();
    };
    run();
    motion.addEventListener("change", onChange);
    return () => {
      window.clearInterval(timer);
      motion.removeEventListener("change", onChange);
    };
  }, [play]);

  const node = NODES[active];
  const travelled = previous ? edgeKey(previous, active) : null;

  return (
    <svg viewBox="0 0 520 420" role="img" aria-label={label} className={className}>
      <g fill="none" strokeWidth="1.2">
        {EDGES.map(([from, to]) => {
          const isTravelled = edgeKey(from, to) === travelled;
          const ends = edgeEnds({ from: NODES[from], to: NODES[to] });
          return (
            <line
              key={edgeKey(from, to)}
              x1={ends.x1}
              y1={ends.y1}
              x2={ends.x2}
              y2={ends.y2}
              className={cn(
                "transition-colors duration-300 stroke-primary/60",
                isTravelled && "stroke-primary stroke-2 motion-reduce:hidden",
              )}
            />
          );
        })}
      </g>

      <g key={active} data-graph-light className="motion-reduce:hidden">
        <circle
          cx={node.x}
          cy={node.y}
          r={node.r + 11}
          fill="none"
          strokeWidth="1.5"
          className="stroke-primary/30 animate-fade-in"
        />
        <circle
          cx={node.x}
          cy={node.y}
          r={node.r + 5}
          fill="none"
          strokeWidth="2"
          className="stroke-primary/50 animate-fade-in"
        />
        <circle
          cx={node.x}
          cy={node.y}
          r={node.r + 1}
          fill="none"
          strokeWidth="2.5"
          className="stroke-primary animate-fade-in"
        />
      </g>

      <g>
        {Object.entries(NODES).map(([key, n]) => (
          <g key={key}>
            <circle
              cx={n.x}
              cy={n.y}
              r={n.r}
              fill="none"
              strokeWidth={NODE_STROKE}
              className="stroke-primary"
            />
            <text
              x={n.x}
              y={n.y + 3}
              textAnchor="middle"
              className="fill-base-content font-mono text-[9px] tracking-wider"
            >
              {n.label}
            </text>
          </g>
        ))}
      </g>
    </svg>
  );
}
