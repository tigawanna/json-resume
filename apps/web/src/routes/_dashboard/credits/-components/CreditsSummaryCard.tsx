import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { creditWalletQueryOptions } from "@/data-access-layer/credits/credits-query-options";
import { clientEnv } from "@/lib/env/client-env";
import { CreditsAccess } from "@/modules/credits/access";
import { PROFILE_WAITLIST_RETURN_TO } from "@/modules/waitlist/claim";
import { useAuth } from "@/services/auth/use-auth";
import { formatLocaleDate } from "@/utils/date-helpers";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { CalendarClock, Coins, Gift, LockKeyhole } from "lucide-react";

/** Live wallet for Premium; explicit locked states never mount its query. */
export function CreditsSummaryCard({
  access,
  userId,
}: {
  access: CreditsAccess;
  userId: string | null;
}) {
  const auth = useAuth();

  return (
    <Card data-test="credits-summary">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Coins className="size-4 text-primary" /> Your balance
        </CardTitle>
      </CardHeader>
      <CardContent>
        {access === "premium" && userId ? (
          <WalletSummary userId={userId} />
        ) : (
          <LockedSummary access={access} waitlisted={auth.claims.waitlist} />
        )}
      </CardContent>
    </Card>
  );
}

function WalletSummary({ userId }: { userId: string }) {
  const query = useQuery(creditWalletQueryOptions({ userId, enabled: true }));
  if (query.isPending) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (query.error || !query.data) {
    return <p className="text-sm text-destructive">Could not load your credits.</p>;
  }

  const wallet = query.data;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-3xl font-semibold text-base-content">
        {wallet.available}
        <span className="ml-2 text-sm font-normal text-muted-foreground">
          credit{wallet.available === 1 ? "" : "s"} available
        </span>
      </p>
      <div className="flex flex-wrap gap-4 text-sm text-muted-foreground">
        <span>
          {wallet.monthly} monthly · resets {formatLocaleDate(wallet.resetsAt)}
        </span>
        {wallet.bonus > 0 ? (
          <span className="inline-flex items-center gap-1 text-base-content">
            <Gift className="size-3.5 text-primary" /> {wallet.bonus} bonus (carry over)
          </span>
        ) : null}
        <span className="inline-flex items-center gap-1">
          <CalendarClock className="size-3.5" />1 credit = 1 résumé
        </span>
      </div>
    </div>
  );
}

function LockedSummary({ access, waitlisted }: { access: CreditsAccess; waitlisted: boolean }) {
  if (clientEnv.VITE_CREDITS_ENABLED !== "true") return null;
  return (
    <div className="flex flex-col items-start gap-2" data-test="credits-summary-locked">
      <LockKeyhole className="size-5 text-muted-foreground" />
      <p className="text-sm font-medium">Premium only</p>
      <p className="max-w-lg text-sm text-muted-foreground">
        {lockedMessage({ access, waitlisted })}
      </p>
      {access === "anonymous" ? (
        <Link
          className="text-sm text-primary underline"
          to="/auth"
          search={{ returnTo: PROFILE_WAITLIST_RETURN_TO }}
        >
          Sign in
        </Link>
      ) : null}
    </div>
  );
}

function lockedMessage({
  access,
  waitlisted,
}: {
  access: CreditsAccess;
  waitlisted: boolean;
}): string {
  if (access === "loading") return "Checking your premium access…";
  if (access === "anonymous") return "Sign in to view your authoritative wallet and reset date.";
  if (waitlisted)
    return "Your waitlist activation is pending. Wallet details appear when Pro is active.";
  return "Join the waitlist below to activate promotional Pro access and your credit wallet.";
}
