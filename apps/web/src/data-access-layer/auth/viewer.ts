import { authService } from "@/services/auth";
import type { ViewerResponseDto } from "@/services/nest/generated/models";
import { normalizeAuthError } from "@/services/auth/types";
import { safeStringToUrl } from "@/utils/url";
import { queryOptions, useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { redirect } from "@tanstack/react-router";
import { createMiddleware } from "@tanstack/react-start";
import { useEffect } from "react";
import { toast } from "sonner";

type ViewerPayload = ViewerResponseDto;
type ViewerUser = ViewerPayload["user"];

export type TViewer = {
  user?: ViewerUser;
};
export type TViewerLoginPayload = { email: string; password: string };

const loggedOutViewer = { data: null, error: null } as const;

async function loadViewer() {
  try {
    const user = await authService.readViewer();
    if (!user) return loggedOutViewer;
    return { data: { user }, error: null };
  } catch (error: unknown) {
    // Viewer feeds the root beforeLoad and every suspense route, so a Nest
    // outage must resolve as signed out rather than hit an error boundary.
    return {
      data: null,
      error: normalizeAuthError({ error, fallback: "Could not load your account" }).message,
    };
  }
}

export const viewerqueryOptions = queryOptions({
  queryKey: ["viewer"],
  retry: false,
  queryFn: loadViewer,
});

export function useViewer() {
  const qc = useQueryClient();
  const logoutMutation = useMutation({
    mutationFn: async () => {
      await authService.signOut();
      qc.removeQueries({ queryKey: ["wallet"] });
      qc.removeQueries({ queryKey: ["credits"] });
      void qc.invalidateQueries(viewerqueryOptions);
      throw redirect({ to: "/dashboard" });
    },
  });
  const viewerQuery = useSuspenseQuery(viewerqueryOptions);
  const errorMessage = viewerQuery.data.error;

  useEffect(() => {
    if (!errorMessage) return;
    // One stable id keeps this to a single toast even though many components
    // call useViewer. Credits never toast; only identity failures do.
    toast.error("Account services are unavailable", {
      id: "viewer-unavailable",
      description: errorMessage,
    });
  }, [errorMessage]);

  return {
    viewerQuery,
    viewer: {
      user: viewerQuery.data.data?.user,
    },
    logoutMutation,
  } as const;
}

export const viewerMiddleware = createMiddleware().server(async ({ next, request }) => {
  const viewer = await loadViewer();
  if (!viewer.data?.user) {
    const returnTo = safeStringToUrl(request.url)?.pathname ?? "/";
    throw redirect({ to: "/auth", search: { returnTo } });
  }
  return await next({
    context: {
      viewer: viewer.data,
    },
  });
});
