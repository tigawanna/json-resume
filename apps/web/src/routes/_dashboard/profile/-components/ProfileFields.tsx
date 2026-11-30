import { formatDistanceToNow } from "date-fns";
import { LucideIcon } from "lucide-react";
import { ReactNode } from "react";

export function ProfileGroup({
  icon: Icon,
  title,
  children,
}: {
  icon: LucideIcon;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-xl bg-base-100 ring-1 ring-base-content/10">
      <header className="relative flex items-center gap-2 px-5 py-3.5 before:absolute before:inset-x-0 before:bottom-0 before:h-px before:bg-base-content/10">
        <Icon className="text-muted-foreground size-4" aria-hidden />
        <h2 className="text-sm font-semibold">{title}</h2>
      </header>
      <div className="flex flex-col">{children}</div>
    </section>
  );
}

export function ProfileRow({
  icon: Icon,
  label,
  value,
  action,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  action?: ReactNode;
}) {
  return (
    <div className="relative flex items-center gap-3 px-5 py-3 before:absolute before:inset-x-5 before:top-0 before:h-px before:bg-base-content/10 first:before:hidden">
      <Icon className="text-muted-foreground size-4 shrink-0" aria-hidden />
      <span className="text-muted-foreground text-sm">{label}</span>
      {action ?? <span className="ml-auto truncate text-sm font-medium">{value}</span>}
    </div>
  );
}

export function formatWhen({ value }: { value: Date | string | null | undefined }): string {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return formatDistanceToNow(date, { addSuffix: true });
}
