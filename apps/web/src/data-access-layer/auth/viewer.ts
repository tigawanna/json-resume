import { authService } from "@/services/auth";
import type { ViewerResponseDto } from "@/services/nest/generated/models";
import { safeStringToUrl } from "@/utils/url";
import { queryOptions, useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { redirect } from "@tanstack/react-router";
import { createMiddleware } from "@tanstack/react-start";

type ViewerPayload = ViewerResponseDto;
type ViewerUser = ViewerPayload["user"];
type ViewerSession = ViewerPayload["session"];

export type TViewer = {
  user?: ViewerUser;
  session?: ViewerSession;
};
export type TViewerLoginPayload = { email: string; password: string };

const loggedOutViewer = { data: null, error: null } as const;

async function loadViewer() {
  const user = await authService.readViewer();
  if (!user) return loggedOutViewer;
  return { data: { user }, error: null };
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
