import { viewerqueryOptions } from "@/data-access-layer/auth/viewer";
import { authService, type AuthResult } from "@/services/auth";
import { sanitizeReturnTo } from "@/services/auth/return-to";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { toast } from "sonner";
import { Route } from "../index";

export function useSignin() {
  const qc = useQueryClient();
  const router = useRouter();
  const { returnTo, callbackURL } = Route.useSearch();
  const navigate = useNavigate({ from: "/auth/" });
  const destination = sanitizeReturnTo({ value: callbackURL || returnTo });

  const finishLogin = async ({ result }: { result: AuthResult }) => {
    if (result.redirectUrl) {
      window.location.href = result.redirectUrl;
      return;
    }
    toast.success("Signed in", {
      description: `Welcome back ${result.user?.name ?? "there"}`,
    });
    await router.invalidate();
    await qc.fetchQuery(viewerqueryOptions);
    void navigate({ to: destination, search: { returnTo: destination } });
  };

  const mutation = useMutation({
    mutationFn: (payload: { email: string; password: string }) =>
      authService.signInWithPassword(payload),
    onSuccess: (result) => finishLogin({ result }),
    onError: (error: unknown) => {
      toast.error("Something went wrong", {
        description: error instanceof Error ? error.message : "Unknown error",
        duration: 10_000,
      });
    },
  });

  const githubMutation = useMutation({
    mutationFn: () => authService.signInWithOAuth({ provider: "github", returnTo: destination }),
    onSuccess: (result) => finishLogin({ result }),
    onError: (error: unknown) => {
      toast.error("GitHub sign-in failed", {
        description: error instanceof Error ? error.message : "Unknown error",
        duration: 10_000,
      });
    },
  });

  const googleMutation = useMutation({
    mutationFn: () => authService.signInWithOAuth({ provider: "google", returnTo: destination }),
    onSuccess: (result) => finishLogin({ result }),
    onError: (error: unknown) => {
      toast.error("Google sign-in failed", {
        description: error instanceof Error ? error.message : "Unknown error",
        duration: 10_000,
      });
    },
  });

  return { mutation, googleMutation, githubMutation, search: { returnTo, callbackURL } };
}
