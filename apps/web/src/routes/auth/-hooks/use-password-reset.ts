import { authService } from "@/services/auth";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";

export function useForgotPassword() {
  return useMutation({
    mutationFn: async ({ email }: { email: string }) => {
      await authService.requestPasswordReset({ email });
    },
    onSuccess() {
      toast.success("Reset email sent", { description: "Check your inbox for the link." });
    },
    onError(error: unknown) {
      toast.error("Could not send the reset email", {
        description: error instanceof Error ? error.message : "Unknown error",
      });
    },
  });
}

export function useConfirmPasswordReset() {
  return useMutation({
    mutationFn: async (input: { oobCode: string; newPassword: string }) => {
      await authService.confirmPasswordReset(input);
    },
    onSuccess() {
      toast.success("Password updated", { description: "You can sign in with the new password." });
    },
    onError(error: unknown) {
      toast.error("Could not reset your password", {
        description: error instanceof Error ? error.message : "Unknown error",
      });
    },
  });
}
