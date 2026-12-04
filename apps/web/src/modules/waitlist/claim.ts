import { hasPremium } from "@/modules/credits/access";
import { AuthSnapshot } from "@/services/auth/types";

export const PROFILE_WAITLIST_HASH = "waitlist";
export const PROFILE_WAITLIST_RETURN_TO = "/profile#waitlist";

export function shouldOfferWaitlistClaim({
  snapshot,
  userId,
}: {
  snapshot: AuthSnapshot;
  userId: string | null;
}): boolean {
  return (
    snapshot.status === "authenticated" &&
    userId !== null &&
    snapshot.user?.emailVerified === true &&
    !snapshot.claims.waitlist &&
    !hasPremium({ snapshot })
  );
}
