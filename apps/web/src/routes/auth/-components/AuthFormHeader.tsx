interface AuthFormHeaderProps {
  title: string;
  description: string;
  eyebrow?: string;
}

export function AuthFormHeader({ title, description, eyebrow }: AuthFormHeaderProps) {
  return (
    <header className="mb-9 flex flex-col gap-3">
      {eyebrow ? (
        <p className="text-primary flex items-center gap-2 font-mono text-[0.65rem] font-medium tracking-[0.2em] uppercase">
          <span className="bg-primary size-1 rounded-full" aria-hidden />
          {eyebrow}
        </p>
      ) : null}
      <h1 className="font-serif text-4xl leading-tight tracking-tight text-pretty sm:text-5xl">
        {title}
      </h1>
      <p className="text-muted-foreground text-sm leading-snug text-pretty">{description}</p>
    </header>
  );
}
