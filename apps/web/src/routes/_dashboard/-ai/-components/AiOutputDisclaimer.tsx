import { cn } from "@/lib/utils";
import { Link } from "@tanstack/react-router";

type AiOutputDisclaimerProps = {
  className?: string;
};

export function AiOutputDisclaimer({ className }: AiOutputDisclaimerProps) {
  return (
    <p
      className={cn("text-[10px] leading-snug text-pretty text-muted-foreground/55", className)}
      data-test="ai-output-disclaimer"
    >
      AI can invent facts or change wording. Check every suggestion against your own records before
      you use it.{" "}
      <Link to="/terms" className="underline underline-offset-2 hover:text-muted-foreground">
        Terms
      </Link>
    </p>
  );
}
