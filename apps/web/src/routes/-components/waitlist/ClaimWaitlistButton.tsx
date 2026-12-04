import { claimWaitlistMutationOptions } from "@/data-access-layer/waitlist/waitlist-query-options";
import { PROFILE_WAITLIST_HASH, shouldOfferWaitlistClaim } from "@/modules/waitlist/claim";
import { refreshWaitlistAccess } from "@/modules/waitlist/refresh-access";
import { useAuth } from "@/services/auth/use-auth";
import { unwrapUnknownError } from "@/utils/errors";
import { useMutation } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";

export function ClaimWaitlistButton({ className }: { className?: string }) {
  const auth = useAuth();
  const navigate = useNavigate();
  const userId = auth.user?.id ?? null;
  const mutation = useMutation({
    ...claimWaitlistMutationOptions,
    async onSuccess(result) {
      if (!result.claimed) {
        void navigate({
          to: "/profile",
          hash: PROFILE_WAITLIST_HASH,
        });
        return;
      }
      try {
        await refreshWaitlistAccess();
        toast.success("Waitlist seat claimed");
      } catch (error: unknown) {
        toast.error("Seat claimed, but premium access could not be refreshed", {
          description: unwrapUnknownError(error).message,
        });
      }
    },
    onError(error: unknown) {
      toast.error("Could not claim the waitlist seat", {
        description: unwrapUnknownError(error).message,
      });
    },
  });

  if (!shouldOfferWaitlistClaim({ snapshot: auth, userId })) return null;

  return (
    <button
      type="button"
      className={className ?? "btn btn-sm btn-primary"}
      disabled={mutation.isPending}
      data-test="claim-waitlist"
      onClick={() => mutation.mutate()}
    >
      {mutation.isPending ? "Claiming…" : "Claim waitlist seat"}
    </button>
  );
}
