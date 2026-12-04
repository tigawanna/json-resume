import { useViewer } from "@/data-access-layer/auth/viewer";
import { creditWalletQueryOptions } from "@/data-access-layer/credits/credits-query-options";
import { clientEnv } from "@/lib/env/client-env";
import { classifyCreditsAccess } from "@/modules/credits/access";
import { PROFILE_WAITLIST_HASH } from "@/modules/waitlist/claim";
import { useAuth } from "@/services/auth/use-auth";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Coins } from "lucide-react";

/** Compact dashboard summary. Wallet queries mount only for verified Premium. */
export function CreditBalanceCard() {
  if (clientEnv.VITE_CREDITS_ENABLED !== "true") return null;
  return (
    <div className="w-full max-w-[90%] md:max-w-[70%]" data-test="credit-balance-card">
      <CreditBalanceCardContent />
    </div>
  );
}

function CreditBalanceCardContent() {
  const auth = useAuth();
  const { viewer } = useViewer();
  const access = classifyCreditsAccess({ snapshot: auth });

  if (access === "premium" && viewer.user) {
    return <PremiumCreditBalance userId={viewer.user.id} />;
  }

  const message = accessMessage({ access, waitlisted: auth.claims.waitlist });
  const openWaitlist = access !== "premium" && !auth.claims.waitlist;
  return (
    <Link
      to={openWaitlist ? "/profile" : "/credits"}
      hash={openWaitlist ? PROFILE_WAITLIST_HASH : undefined}
      className="flex items-center gap-3 rounded-lg border border-border/60 bg-base-100 px-4 py-3 transition-colors hover:border-primary/40"
    >
      <Coins className="size-5 shrink-0 text-primary" />
      <span className="text-sm text-muted-foreground">{message}</span>
      <span className="ml-auto text-xs text-primary">View →</span>
    </Link>
  );
}

function PremiumCreditBalance({ userId }: { userId: string }) {
  const {
    data: wallet,
    isPending,
    error,
  } = useQuery(creditWalletQueryOptions({ userId, enabled: true }));

  return (
    <Link
      to="/credits"
      className="flex items-center gap-3 rounded-lg border border-border/60 bg-base-100 px-4 py-3 transition-colors hover:border-primary/40"
    >
      <Coins className="size-5 shrink-0 text-primary" />
      {isPending || !wallet ? (
        <span className="text-sm text-muted-foreground">
          {error ? "Could not load credits" : "Credits…"}
        </span>
      ) : (
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 text-sm">
          <span className="font-medium text-base-content">
            {wallet.available} résumé credit{wallet.available === 1 ? "" : "s"}
          </span>
          <span className="ml-auto text-xs text-primary">Manage →</span>
        </span>
      )}
    </Link>
  );
}

function accessMessage({
  access,
  waitlisted,
}: {
  access: ReturnType<typeof classifyCreditsAccess>;
  waitlisted: boolean;
}): string {
  if (access === "loading") return "Checking premium access…";
  if (access === "anonymous") return "Sign in to view résumé credits";
  if (waitlisted) return "Pro activation pending";
  return "Join the waitlist for Pro credits";
}
