import { useViewer } from "@/data-access-layer/auth/viewer";
import { authService } from "@/services/auth";
import { unwrapUnknownError } from "@/utils/errors";
import { useMutation } from "@tanstack/react-query";
import { MailWarning } from "lucide-react";
import { toast } from "sonner";

export function UnverifiedEmailBanner() {
  const { viewer } = useViewer();
  const resend = useMutation({
    mutationFn: async () => {
      await authService.sendEmailVerification();
    },
    onSuccess() {
      toast.success("Verification email sent", { description: "Check your inbox for the link." });
    },
    onError(error: unknown) {
      toast.error("Could not send the verification email", {
        description: unwrapUnknownError(error).message,
      });
    },
  });

  if (viewer.user?.emailVerified !== false) return null;

  return (
    <div
      role="status"
      data-test="unverified-email-banner"
      className="bg-warning/10 text-warning-content border-warning/30 mx-4 mt-3 flex flex-wrap items-center gap-3 rounded-lg border px-4 py-3 text-sm"
    >
      <MailWarning className="size-5 shrink-0" aria-hidden />
      <span className="flex-1">
        Your email isn&apos;t verified yet. Check your inbox to finish setting up sync.
      </span>
      <button
        type="button"
        className="btn btn-sm btn-outline"
        disabled={resend.isPending}
        data-test="resend-verification-banner"
        onClick={() => resend.mutate()}
      >
        {resend.isPending ? "Sending…" : "Resend email"}
      </button>
    </div>
  );
}
