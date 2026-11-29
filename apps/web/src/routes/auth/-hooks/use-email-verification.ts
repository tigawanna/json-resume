import { authService } from "@/services/auth";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";

export function useSendEmailVerification() {
  return useMutation({
    mutationFn: async () => {
      await authService.sendEmailVerification();
    },
    onSuccess() {
      toast.success("Verification email sent", { description: "Check your inbox for the link." });
    },
    onError(error: unknown) {
      toast.error("Could not send the verification email", {
        description: error instanceof Error ? error.message : "Unknown error",
      });
    },
  });
}

export function useApplyEmailVerification() {
  return useMutation({
    mutationFn: async ({ oobCode }: { oobCode: string }) => {
      await authService.applyEmailVerification({ oobCode });
    },
    meta: { invalidates: [["viewer"]] },
  });
}
