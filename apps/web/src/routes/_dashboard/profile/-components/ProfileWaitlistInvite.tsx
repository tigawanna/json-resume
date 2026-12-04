import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { PROFILE_WAITLIST_HASH } from "@/modules/waitlist/claim";
import { logWaitlistAuthSession } from "@/modules/waitlist/debug-session";
import { ClaimWaitlistButton } from "@/routes/-components/waitlist/ClaimWaitlistButton";
import { WaitlistJoinDialog } from "@/routes/-components/waitlist/WaitlistJoinDialog";
import { useAuth } from "@/services/auth/use-auth";
import { useLocation } from "@tanstack/react-router";
import { Mailbox } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export function ProfileWaitlistInvite({ emailVerified }: { emailVerified: boolean }) {
  const [joinOpen, setJoinOpen] = useState(false);
  const sectionRef = useRef<HTMLElement>(null);
  const auth = useAuth();
  const hash = useLocation({
    select: (location) => location.hash.replace(/^#/, ""),
  });
  const highlighted = hash === PROFILE_WAITLIST_HASH;

  useEffect(() => {
    logWaitlistAuthSession({ label: "profile waitlist", snapshot: auth });
  }, [auth]);

  useEffect(() => {
    if (!highlighted) return;
    sectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [highlighted]);

  return (
    <>
      <section
        ref={sectionRef}
        id={PROFILE_WAITLIST_HASH}
        data-test="profile-waitlist-section"
        className={cn(
          "relative overflow-hidden rounded-2xl px-5 py-5 ring-1 transition-[box-shadow,background-color]",
          highlighted
            ? "bg-primary/12 ring-primary/45 shadow-[0_0_0_4px] shadow-primary/15"
            : "bg-primary/[0.07] ring-primary/20",
        )}
      >
        <div
          aria-hidden
          className="pointer-events-none absolute -right-8 -top-10 size-36 rounded-full bg-primary/10 blur-2xl"
        />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-start">
          <div className="bg-primary/15 text-primary flex size-11 shrink-0 items-center justify-center rounded-2xl">
            <Mailbox className="size-5" aria-hidden />
          </div>
          <div className="min-w-0 flex-1 space-y-3">
            <div className="space-y-1">
              <p className="text-primary text-xs font-medium tracking-[0.16em] uppercase">
                Promotional Pro
              </p>
              <h3 className="text-base font-semibold tracking-tight">
                {highlighted
                  ? "No waitlist seat for this email yet"
                  : "Unlock Pro credits from the waitlist"}
              </h3>
              <p className="text-muted-foreground max-w-lg text-sm leading-relaxed">
                {highlighted
                  ? "Join with this account email first. After you are on the list, claim the seat here to activate promotional Pro access."
                  : "Join with this account email, then claim the seat once it is on the list. Claim only after the email is verified."}
              </p>
            </div>
            <ol className="grid gap-2 sm:grid-cols-2">
              <WaitlistStep
                step="1"
                title="Join"
                detail="Add this email to the waitlist."
                active={highlighted}
              />
              <WaitlistStep
                step="2"
                title="Claim"
                detail={
                  emailVerified
                    ? "Link the seat to this account."
                    : "Verify email, then claim the seat."
                }
                active={false}
              />
            </ol>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button
                type="button"
                size="sm"
                onClick={() => setJoinOpen(true)}
                data-test="profile-waitlist-join"
              >
                Join the waitlist
              </Button>
              <ClaimWaitlistButton className="btn btn-sm btn-ghost ring-1 ring-base-content/10" />
            </div>
          </div>
        </div>
      </section>
      <WaitlistJoinDialog open={joinOpen} onOpenChange={setJoinOpen} source="dashboard" />
    </>
  );
}

function WaitlistStep({
  step,
  title,
  detail,
  active,
}: {
  step: string;
  title: string;
  detail: string;
  active: boolean;
}) {
  return (
    <li
      className={cn(
        "flex items-start gap-3 rounded-xl px-3 py-2.5 ring-1",
        active ? "bg-base-100/80 ring-primary/30" : "bg-base-100/50 ring-base-content/10",
      )}
    >
      <span
        className={cn(
          "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
          active ? "bg-primary text-primary-content" : "bg-base-200 text-muted-foreground",
        )}
      >
        {step}
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-medium">{title}</span>
        <span className="text-muted-foreground block text-xs leading-snug">{detail}</span>
      </span>
    </li>
  );
}
