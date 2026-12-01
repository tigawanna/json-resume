import { OutOfCreditsDialog } from "@/components/credits/OutOfCreditsDialog";
import { DashboardLayout } from "@/components/dashoboard-sidebar/DashboardLayout";
import { FpsCounter } from "@/components/fps-counter/FpsCounter";
import { useViewer } from "@/data-access-layer/auth/viewer";
import { EventSourcedDbProvider } from "@/data-access-layer/event-sourced/provider";
import { SentryRouterErrorComponent } from "@/lib/sentry/error-boundary";
import { RouterNotFoundComponent } from "@/lib/tanstack/router/RouterNotFoundComponent";
import { RouterPendingComponent } from "@/lib/tanstack/router/RouterPendingComponent";
import { AppConfig } from "@/utils/system";
import { createFileRoute } from "@tanstack/react-router";
import { DashboardAssistant } from "./-ai/-components/dashboard-assistant/DashboardAssistant";
import { ClaimWaitlistBanner } from "./-components/ClaimWaitlistBanner";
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

  return (
    <EventSourcedDbProvider fallback={<RouterPendingComponent height="h-dvh" />}>
      <UnverifiedEmailBanner />
      <ClaimWaitlistBanner />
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
