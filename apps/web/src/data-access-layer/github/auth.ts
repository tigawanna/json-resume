import { authService } from "@/services/auth";
import { sanitizeReturnTo } from "@/services/auth/return-to";
import { mutationOptions } from "@tanstack/react-query";

export const githubAuthRedirect = {
  to: "/auth/github",
  search: { returnTo: "/dashboard/projects" },
} as const;

/**
 * GitHub data access needs a Firebase GitHub session. The popup keeps the
 * browser on the frontend, so returnTo is sanitized before navigation.
 */
export const githubAuthMutationOptions = mutationOptions({
  mutationFn: async ({ callbackURL }: { callbackURL: string }) =>
    authService.signInWithOAuth({
      provider: "github",
      returnTo: sanitizeReturnTo({ value: callbackURL }),
    }),
});
