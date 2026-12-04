import { PROFILE_WAITLIST_HASH, shouldOfferWaitlistClaim } from "@/modules/waitlist/claim";
import { ClaimWaitlistButton } from "@/routes/-components/waitlist/ClaimWaitlistButton";
import { useAuth } from "@/services/auth/use-auth";
import { Link } from "@tanstack/react-router";
import { Mailbox } from "lucide-react";

export function ClaimWaitlistBanner() {
  const auth = useAuth();
  if (!shouldOfferWaitlistClaim({ snapshot: auth, userId: auth.user?.id ?? null })) return null;

  return (
    <div
      role="status"
      data-test="claim-waitlist-banner"
      className="bg-primary/10 text-base-content border-primary/30 mx-4 mt-3 flex flex-wrap items-center gap-3 rounded-lg border px-4 py-3 text-sm"
    >
      <Mailbox className="size-5 shrink-0 text-primary" aria-hidden />
      <span className="flex-1">
        Already on the waitlist with this email? Claim your seat to unlock promotional Pro credits.
      </span>
      <ClaimWaitlistButton />
      <Link
        to="/profile"
        hash={PROFILE_WAITLIST_HASH}
        className="btn btn-sm btn-ghost"
        data-test="claim-waitlist-profile-link"
      >
        Profile
      </Link>
    </div>
  );
}
