import { viewerqueryOptions } from "@/data-access-layer/auth/viewer";
import { authService, type AuthResult } from "@/services/auth";
import { sanitizeReturnTo } from "@/services/auth/return-to";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useRouter, useSearch } from "@tanstack/react-router";
import { toast } from "sonner";

export type SignupUserPayload = {
  name: string;
  email: string;
  password: string;
  passwordConfirm: string;
  image: string | undefined;
};

export function useSignup() {
  const { returnTo } = useSearch({ from: "/auth/signup" });
  const qc = useQueryClient();
  const router = useRouter();
  const navigate = useNavigate();
  const destination = sanitizeReturnTo({ value: returnTo ?? "/dashboard" });

  const mutation = useMutation({
    mutationFn: (input: SignupUserPayload) =>
      authService.signUpWithPassword({
        name: input.name,
        email: input.email,
        password: input.password,
        image: input.image,
      }),
    async onSuccess(result: AuthResult) {
      toast.success("Signed up", { description: `Welcome ${result.user?.name ?? "there"}` });
      try {
        await authService.sendEmailVerification();
        toast.info("Check your inbox to verify your email");
      } catch (error: unknown) {
        toast.error("Could not send the verification email", {
          description: error instanceof Error ? error.message : "Unknown error",
        });
      }
      await router.invalidate();
      await qc.fetchQuery(viewerqueryOptions);
      void navigate({ to: destination });
    },
    onError(error: unknown) {
      toast.error("Something went wrong", {
        description: error instanceof Error ? error.message : "Unknown error",
        duration: 10_000,
      });
    },
  });

  const githubMutation = useMutation({
    mutationFn: () => authService.signInWithOAuth({ provider: "github", returnTo: destination }),
    async onSuccess(result: AuthResult) {
      if (result.redirectUrl) {
        window.location.href = result.redirectUrl;
        return;
      }
      await router.invalidate();
      await qc.fetchQuery(viewerqueryOptions);
      void navigate({ to: destination });
    },
    onError(error: unknown) {
      toast.error("GitHub sign-up failed", {
        description: error instanceof Error ? error.message : "Unknown error",
        duration: 10_000,
      });
    },
  });

  const googleMutation = useMutation({
    mutationFn: () => authService.signInWithOAuth({ provider: "google", returnTo: destination }),
    async onSuccess(result: AuthResult) {
      if (result.redirectUrl) {
        window.location.href = result.redirectUrl;
        return;
      }
      await router.invalidate();
      await qc.fetchQuery(viewerqueryOptions);
      void navigate({ to: destination });
    },
    onError(error: unknown) {
      toast.error("Google sign-up failed", {
        description: error instanceof Error ? error.message : "Unknown error",
        duration: 10_000,
      });
    },
  });

  return { mutation, googleMutation, githubMutation, destination };
}
