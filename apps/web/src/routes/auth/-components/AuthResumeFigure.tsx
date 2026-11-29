const rows = [
  { title: "w-3/5", detail: "w-4/5" },
  { title: "w-1/2", detail: "w-3/4" },
  { title: "w-2/5", detail: "w-5/6" },
];

export function AuthResumeFigure() {
  return (
    <figure className="w-full max-w-sm border border-border/60 bg-base-100/70 p-5">
      <figcaption className="mb-5 flex items-center justify-between gap-4 font-mono text-[0.6rem] tracking-[0.18em] text-muted-foreground uppercase">
        <span>résumé.json</span>
        <span className="text-primary">01 / 01</span>
      </figcaption>

      <div className="flex flex-col gap-4">
        {rows.map((row, index) => (
          <div key={index} className="flex items-start gap-3">
            <span className="bg-primary mt-1.5 size-1.5 shrink-0 rounded-full" aria-hidden />
            <div className="flex flex-1 flex-col gap-2">
              <span className={`bg-primary/30 h-2 rounded-full ${row.title}`} aria-hidden />
              <span className={`bg-primary/30 h-2 rounded-full ${row.detail}`} aria-hidden />
            </div>
          </div>
        ))}
      </div>

      <div className="mt-5 flex items-center justify-between gap-4 border-t border-border/60 pt-4">
        <span className="bg-primary/30 h-2 w-16 rounded-full" aria-hidden />
        <span className="font-mono text-[0.6rem] tracking-[0.12em] text-muted-foreground uppercase">
          PDF ready
        </span>
      </div>
    </figure>
  );
}
