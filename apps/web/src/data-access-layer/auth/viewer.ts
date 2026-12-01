import { authService } from "@/services/auth";
import type { AuthUser, PasswordInput } from "@/services/auth/types";
import { useAuth } from "@/services/auth/use-auth";
import { safeStringToUrl } from "@/utils/url";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { redirect } from "@tanstack/react-router";
import { createMiddleware } from "@tanstack/react-start";

export type TViewer = {
  user?: AuthUser;
};
export type TViewerLoginPayload = PasswordInput;

export async function loadViewer(): Promise<TViewer> {
  const user = await authService.readViewer();
  return { user: user ?? undefined };
}

export function useViewer() {
  const qc = useQueryClient();
  const auth = useAuth();
  const logoutMutation = useMutation({
    mutationFn: async () => {
      await authService.signOut();
      qc.removeQueries({ queryKey: ["wallet"] });
      qc.removeQueries({ queryKey: ["credits"] });
      throw redirect({ to: "/dashboard" });
    },
  });

  return {
    viewer: { user: auth.user ?? undefined },
    logoutMutation,
  } as const;
}

export const viewerMiddleware = createMiddleware().server(async ({ next, request }) => {
  const viewer = await loadViewer();
  if (!viewer.user) {
    const returnTo = safeStringToUrl(request.url)?.pathname ?? "/";
    throw redirect({ to: "/auth", search: { returnTo } });
  }
  return await next({
    context: {
      viewer,
    },
  });
});
