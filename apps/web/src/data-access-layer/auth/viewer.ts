import { authService } from "@/services/auth";
import { viewerControllerViewer } from "@/services/nest/client";
import { ResponseError } from "@/services/nest/generated/.kubb/client";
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

function firebaseViewer(snapshot: AuthSnapshot) {
  const user = snapshot.user;
  if (snapshot.error) throw snapshot.error;
  if (!user) return loggedOutViewer;
  return {
    data: {
      user: {
        id: user.id,
        name: user.name ?? "",
        email: user.email ?? "",
        emailVerified: user.emailVerified,
        image: user.image,
        role: snapshot.claims.appRole,
        banned: null,
        banReason: null,
        banExpires: null,
        createdAt: "",
        updatedAt: "",
      },
    },
    error: null,
  };
}

function waitForFirebaseSession() {
  return new Promise<AuthSnapshot>((resolve) => {
    const unsubscribe = authService.observe({
      onChange(snapshot) {
        if (snapshot.status === "loading") return;
        unsubscribe();
        resolve(snapshot);
      },
    });
  });
}

async function loadViewer() {
  if (authService.provider === "firebase") {
    if (typeof window === "undefined") return loggedOutViewer;
    return firebaseViewer(await waitForFirebaseSession());
  }
  try {
    const session = await viewerControllerViewer<true>();
    return {
      data: { user: session.user, session: session.session },
      error: null,
    };
  } catch (err: unknown) {
    if (!(ResponseError.is(err) && err.status === 401)) {
      console.warn("[auth] viewer query failed; treating as logged out", err);
    }
    return loggedOutViewer;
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
      void qc.invalidateQueries(viewerqueryOptions);
      throw redirect({ to: "/dashboard" });
    },
  });
  const viewerQuery = useSuspenseQuery(viewerqueryOptions);

  return {
    viewerQuery,
    viewer: {
      user: viewerQuery.data.data?.user,
      session: viewerQuery.data.data?.session,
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
