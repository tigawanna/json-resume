import { OutOfCreditsDialog } from "@/components/credits/OutOfCreditsDialog";
import { DashboardLayout } from "@/components/dashoboard-sidebar/DashboardLayout";
import { FpsCounter } from "@/components/fps-counter/FpsCounter";
import { useViewer } from "@/data-access-layer/auth/viewer";
import { EventSourcedDbProvider } from "@/data-access-layer/event-sourced/provider";
import { claimWaitlistMutationOptions } from "@/data-access-layer/waitlist/waitlist-query-options";
import { SentryRouterErrorComponent } from "@/lib/sentry/error-boundary";
import { RouterNotFoundComponent } from "@/lib/tanstack/router/RouterNotFoundComponent";
import { RouterPendingComponent } from "@/lib/tanstack/router/RouterPendingComponent";
import { shouldClaimWaitlist } from "@/modules/waitlist/claim";
import { authService } from "@/services/auth";
import { useAuth } from "@/services/auth/use-auth";
import { AppConfig } from "@/utils/system";
import { useMutation } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { DashboardAssistant } from "./-ai/-components/dashboard-assistant/DashboardAssistant";
import {
  dashboard_account_routes,
  dashboard_admin_routes,
  getDashboardPrimaryRoutes,
} from "./-components/dashboard_routes";
import { UnverifiedEmailBanner } from "./-components/UnverifiedEmailBanner";

export const Route = createFileRoute("/_dashboard")({
  ssr: false,
  pendingComponent: () => <RouterPendingComponent />,
  notFoundComponent: () => <RouterNotFoundComponent />,
  errorComponent: SentryRouterErrorComponent,
  component: DashboardShell,
  head: () => ({
    meta: [
      {
        title: `${AppConfig.name} | Dashboard`,
        description: "Your résumé JSON and PDF exports",
      },
    ],
  }),
});

function DashboardShell() {
  const primaryRoutes = getDashboardPrimaryRoutes();
  const { viewer } = useViewer();
  const auth = useAuth();
  const userId = viewer.user?.id ?? null;
  const attemptedUserId = useRef<string | null>(null);

  // Link an existing waitlist entry once per account. Claims already projected
  // by Firebase skip the request; failures remain non-fatal.
  const { mutate: claimWaitlist } = useMutation({
    ...claimWaitlistMutationOptions,
    async onSuccess(result) {
      if (!result.claimed) return;
      try {
        await authService.refreshClaims();
      } catch {
        // Query-meta invalidation still runs; the next dashboard visit can retry.
      }
    },
    onError(_error: unknown) {
      // Best-effort by design.
    },
  });

  useEffect(() => {
    if (!shouldClaimWaitlist({ snapshot: auth, userId })) return;
    if (attemptedUserId.current === userId) return;
    attemptedUserId.current = userId;
    claimWaitlist();
  }, [auth, claimWaitlist, userId]);

  return (
    <EventSourcedDbProvider fallback={<RouterPendingComponent height="h-dvh" />}>
      <UnverifiedEmailBanner />
      <DashboardLayout
        sidebarRoutes={primaryRoutes}
        sidebarLabel="Menu"
        accountRoutes={dashboard_account_routes}
        accountLabel="Account"
        adminRoutes={viewer.user?.role === "admin" ? dashboard_admin_routes : []}
        adminLabel="Administration"
      />
      <DashboardAssistant />
      <OutOfCreditsDialog />
      <FpsCounter label="dashboard" />
    </EventSourcedDbProvider>
  );
}
