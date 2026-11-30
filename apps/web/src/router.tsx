import * as Sentry from "@sentry/tanstackstart-react";
import { createRouter } from "@tanstack/react-router";
import { setupRouterSsrQueryIntegration } from "@tanstack/react-router-ssr-query";

// Import the generated route tree
import { clientEnv } from "./lib/env/client-env";
import { firebaseConfig } from "./lib/firebase/config";
import { getTanstackQueryContext } from "./lib/tanstack/query/query-provider";
import { RouterNotFoundComponent } from "./lib/tanstack/router/RouterNotFoundComponent";
import { RouterPendingComponent } from "./lib/tanstack/router/RouterPendingComponent";
import { SentryRouterErrorComponent } from "./lib/sentry/error-boundary";
import { registerAnalytics } from "./modules/analytics/register";
import { authService } from "./services/auth";
import { routeTree } from "./routeTree.gen";

// Create a new router instance
export const getRouter = async () => {
  const tanstackQueryContext = getTanstackQueryContext();
  const router = createRouter({
    routeTree,
    defaultPendingComponent: () => <RouterPendingComponent />,
    defaultNotFoundComponent: () => <RouterNotFoundComponent />,
    defaultErrorComponent: SentryRouterErrorComponent,
    context: {
      ...tanstackQueryContext,
    },
    defaultPreload: "intent",
  });

  setupRouterSsrQueryIntegration({ router, queryClient: tanstackQueryContext.queryClient });

  if (!router.isServer) {
    Sentry.addIntegration(Sentry.tanstackRouterBrowserTracingIntegration(router));

    if (clientEnv.VITE_FIREBASE_ANALYTICS_ENABLED === "true") {
      // Keep the Analytics SDK out of the server bundle and off the critical path.
      void import("@/lib/firebase/analytics").then(({ createFirebaseAnalyticsGateway }) => {
        registerAnalytics({
          analytics: createFirebaseAnalyticsGateway({ config: firebaseConfig }),
          observeNavigation: ({ onNavigate }) => {
            // The SDK loads after boot, so record the current page explicitly.
            onNavigate({
              pathname: router.state.location.pathname,
              href: window.location.href,
            });
            return router.subscribe("onResolved", ({ toLocation }) => {
              onNavigate({
                pathname: toLocation.pathname,
                href: window.location.href,
              });
            });
          },
          observeIdentity: ({ onChange }) => authService.observe({ onChange }),
        });
      });
    }
  }

  return router;
};
