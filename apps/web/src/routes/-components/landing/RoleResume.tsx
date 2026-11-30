type RoleResumeProps = {
  title: string;
  profile: string;
  bullets: readonly string[];
  skills: readonly string[];
};

const LABEL = "font-mono text-[9px] uppercase tracking-[0.2em] text-muted-foreground";

export function RoleResume({ title, profile, bullets, skills }: RoleResumeProps) {
  return (
    <div className="border border-border/50 bg-base-100 p-5 md:p-6">
      <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
        <span>Preview / tailored résumé</span>
        <span className="text-primary">Selected</span>
      </div>

      <h4 className="mt-5 font-serif text-2xl tracking-tight text-base-content">Dana Okafor</h4>
      <p className="mt-1 font-mono text-[10px] tracking-[0.12em] text-primary uppercase">{title}</p>

      <div className="mt-5 border-t border-border/50 pt-3">
        <p className={LABEL}>Profile</p>
        <p className="mt-1.5 text-xs leading-relaxed text-base-content/80">{profile}</p>
      </div>

      <div className="mt-4 border-t border-border/50 pt-3">
        <p className={LABEL}>Experience</p>
        <ul className="mt-2 space-y-1.5">
          {bullets.map((bullet) => (
            <li key={bullet} className="flex gap-2 text-xs leading-relaxed text-base-content/80">
              <span aria-hidden className="shrink-0 text-primary">
                —
              </span>
              {bullet}
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-4 border-t border-border/50 pt-3">
        <p className={LABEL}>Skills</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {skills.slice(0, 4).map((skill) => (
            <span
              key={skill}
              className="border border-primary/30 px-2 py-1 font-mono text-[10px] text-base-content"
            >
              {skill}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
