import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CreditsAccess } from "@/modules/credits/access";
import { PROFILE_WAITLIST_RETURN_TO } from "@/modules/waitlist/claim";
import { WaitlistJoinDialog } from "@/routes/-components/waitlist/WaitlistJoinDialog";
import { useAuth } from "@/services/auth/use-auth";
import { Link } from "@tanstack/react-router";
import { Clock3, Mailbox } from "lucide-react";
import { useState } from "react";

/** Claim-derived waitlist state; never infers access from a wallet response. */
export function CreditsWaitlistCard({ access }: { access: CreditsAccess }) {
  const auth = useAuth();
  const [joinOpen, setJoinOpen] = useState(false);

  if (access === "premium" || access === "loading") return null;
  if (access === "free" && auth.claims.waitlist) {
    return (
      <Card data-test="credits-waitlist-pending">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Clock3 className="size-4 text-primary" /> Pro activation pending
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="max-w-md text-sm text-muted-foreground">
            You&apos;re on the waitlist. Your wallet and ledger will appear as soon as promotional
            Premium access is active.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card data-test="credits-waitlist-card">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Mailbox className="size-4 text-primary" /> Unlock résumé credits with Pro
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-md text-sm text-muted-foreground">
          Join the waitlist to activate promotional Pro access, including your monthly credit
          wallet. No payment is required.
        </p>
        {access === "anonymous" ? (
          <Button asChild type="button" size="sm">
            <Link to="/auth" search={{ returnTo: PROFILE_WAITLIST_RETURN_TO }}>
              Sign in to join
            </Link>
          </Button>
        ) : (
          <Button type="button" size="sm" onClick={() => setJoinOpen(true)}>
            Join the waitlist
          </Button>
        )}
        <WaitlistJoinDialog open={joinOpen} onOpenChange={setJoinOpen} source="dashboard" />
      </CardContent>
    </Card>
  );
}
