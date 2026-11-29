import { Check } from "lucide-react";
import { AuthResumeFigure } from "./AuthResumeFigure";

const highlights = [
  "One JSON résumé, tailored to any job",
  "Export a clean PDF in seconds",
  "Sync your library across devices",
];

const fineDots = {
  backgroundImage:
    "radial-gradient(circle, color-mix(in oklch, var(--color-primary) 32%, transparent) 1px, transparent 1px)",
  backgroundSize: "22px 22px",
};

const wideDots = {
  backgroundImage:
    "radial-gradient(circle, color-mix(in oklch, var(--color-primary) 20%, transparent) 1.5px, transparent 1.5px)",
  backgroundSize: "88px 88px",
  backgroundPosition: "11px 11px",
};

export function AuthSplitShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-base-100 flex min-h-screen w-full">
      <aside className="relative hidden w-1/2 flex-col gap-8 overflow-hidden border-r border-border/60 bg-base-200/40 px-10 py-12 lg:flex xl:px-16">
        <div aria-hidden className="pointer-events-none absolute inset-0" style={fineDots} />
        <div aria-hidden className="pointer-events-none absolute inset-0" style={wideDots} />

        <div className="relative z-10 flex items-center gap-3">
          <img src="/logo.svg" alt="" className="size-9" />
          <span className="font-mono text-xs font-medium tracking-[0.18em] text-base-content uppercase">
            CraVted
          </span>
        </div>

        <div className="relative z-10 flex flex-1 flex-col justify-center gap-9">
          <AuthResumeFigure />

          <div className="max-w-md">
            <div className="mb-6 flex items-center gap-3">
              <span className="bg-primary h-px w-8" />
              <p className="text-primary font-mono text-[0.65rem] font-medium tracking-[0.2em] uppercase">
                For every application
              </p>
            </div>
            <h2 className="font-serif text-4xl leading-[1.1] tracking-tight text-balance md:text-5xl">
              Your résumé, ready for <span className="text-primary">every application.</span>
            </h2>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-muted-foreground">
              Write your career once. Let the right words find the right job, every time.
            </p>
            <ul className="mt-7 border-t border-border/60">
              {highlights.map((highlight, index) => (
                <li
                  key={highlight}
                  className="flex items-start gap-4 border-b border-border/60 py-3 text-sm"
                >
                  <span className="text-muted-foreground mt-0.5 font-mono text-[0.65rem]">
                    0{index + 1}
                  </span>
                  <span className="min-w-0 flex-1 text-base-content/85">{highlight}</span>
                  <Check className="text-primary mt-0.5 size-4 shrink-0" aria-hidden />
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="relative z-10 flex items-end justify-between gap-6">
          <p className="text-muted-foreground font-mono text-[0.65rem]">© 2026 CraVted</p>
          <p className="text-muted-foreground font-mono text-[0.65rem]">Local-first by design</p>
        </div>
      </aside>

      <main className="flex min-h-screen w-full flex-1 items-center justify-center px-6 py-12 lg:w-1/2">
        <div className="w-full max-w-[34rem]">{children}</div>
      </main>
    </div>
  );
}
