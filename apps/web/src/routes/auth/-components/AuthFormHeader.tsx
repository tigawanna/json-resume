interface AuthFormHeaderProps {
  title: string;
  description: string;
}

export function AuthFormHeader({ title, description }: AuthFormHeaderProps) {
  return (
    <header className="mb-10 flex flex-col items-center gap-3 text-center">
      <h1 className="font-serif text-4xl leading-tight tracking-tight text-balance sm:text-5xl">
        {title}
      </h1>
      <p className="text-muted-foreground max-w-sm text-sm leading-relaxed text-pretty">
        {description}
      </p>
    </header>
  );
}
