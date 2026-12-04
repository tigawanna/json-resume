import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { CREDIT_POLICY } from "@/config/credits";
import {
  CreditAction,
  CreditDenial,
  OUT_OF_CREDITS_EVENT,
  PREMIUM_REQUIRED_EVENT,
} from "@/data-access-layer/event-sourced/resume/resume-credit-guard";
import { PROFILE_WAITLIST_HASH } from "@/modules/waitlist/claim";
import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";

type CreditDialogState =
  | { kind: "insufficient"; denial: CreditDenial }
  | { kind: "premium-required"; action: CreditAction };

function readAction({ value }: { value: unknown }): CreditAction | null {
  if (value === "create" || value === "clone" || value === "import" || value === "tailor") {
    return value;
  }
  return null;
}

function readDenial({ value }: { value: unknown }): CreditDenial | null {
  if (typeof value !== "object" || value === null) return null;
  const action = readAction({ value: "action" in value ? value.action : null });
  const available = "available" in value ? value.available : null;
  const resetsAt = "resetsAt" in value ? value.resetsAt : null;
  if (!action || typeof available !== "number" || typeof resetsAt !== "string") return null;
  return { action, available, resetsAt };
}

/** One dialog for both metered denials, reachable from UI and AI write tools. */
export function OutOfCreditsDialog() {
  const [state, setState] = useState<CreditDialogState | null>(null);

  useEffect(() => {
    function onDenied(event: Event) {
      if (!(event instanceof CustomEvent)) return;
      const denial = readDenial({ value: event.detail });
      if (denial) setState({ kind: "insufficient", denial });
    }
    function onPremiumRequired(event: Event) {
      if (!(event instanceof CustomEvent)) return;
      const detail = event.detail;
      const action = readAction({
        value:
          typeof detail === "object" && detail !== null && "action" in detail
            ? detail.action
            : null,
      });
      if (action) setState({ kind: "premium-required", action });
    }
    window.addEventListener(OUT_OF_CREDITS_EVENT, onDenied);
    window.addEventListener(PREMIUM_REQUIRED_EVENT, onPremiumRequired);
    return () => {
      window.removeEventListener(OUT_OF_CREDITS_EVENT, onDenied);
      window.removeEventListener(PREMIUM_REQUIRED_EVENT, onPremiumRequired);
    };
  }, []);

  const premiumRequired = state?.kind === "premium-required";
  const resetDate =
    state?.kind === "insufficient"
      ? new Date(state.denial.resetsAt).toLocaleDateString(undefined, {
          month: "long",
          day: "numeric",
          year: "numeric",
        })
      : "";

  return (
    <Dialog open={state !== null} onOpenChange={(open) => !open && setState(null)}>
      <DialogContent
        className="sm:max-w-md"
        data-test={premiumRequired ? "premium-required-dialog" : "out-of-credits-dialog"}
      >
        <DialogHeader>
          <DialogTitle>
            {premiumRequired ? "Premium required" : "Out of résumé credits"}
          </DialogTitle>
          <DialogDescription>
            {premiumRequired
              ? "Join the waitlist to activate promotional Pro access and résumé credits. Editing existing résumés is always free."
              : `You've used your ${CREDIT_POLICY.monthlyCredits} résumés this month. Credits reset on ${resetDate}. Editing existing résumés is always free.`}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setState(null)}>
            Got it
          </Button>
          <Button asChild onClick={() => setState(null)}>
            <Link
              to={premiumRequired ? "/profile" : "/credits"}
              hash={premiumRequired ? PROFILE_WAITLIST_HASH : undefined}
              data-test="out-of-credits-credits-link"
            >
              {premiumRequired ? "Join waitlist" : "View credits"}
            </Link>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
