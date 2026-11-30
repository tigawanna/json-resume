import type { AnalyticsGateway } from "@/lib/firebase/analytics";
import type { AuthSnapshot } from "@/services/auth";

type Navigation = {
  /** Pathname of the resolved route, including the leading slash. */
  pathname: string;
  /** Full browser URL for the GA4 `page_location` parameter. */
  href: string;
};

/**
 * Connect SPA navigations and auth changes to analytics. Observers are injected
 * so the wiring can be tested without a router, auth service, or Firebase SDK.
 */
export function registerAnalytics({
  analytics,
  observeNavigation,
  observeIdentity,
}: {
  analytics: AnalyticsGateway;
  observeNavigation: (input: { onNavigate: (navigation: Navigation) => void }) => () => void;
  observeIdentity: (input: { onChange: (snapshot: AuthSnapshot) => void }) => () => void;
}): () => void {
  let last: Navigation | null = null;
  const stopNavigation = observeNavigation({
    onNavigate: ({ pathname, href }) => {
      // Initial page views and the router's first `onResolved` can race.
      if (last?.pathname === pathname && last.href === href) return;
      last = { pathname, href };
      analytics.trackPageView({ path: pathname, location: href });
    },
  });
  const stopIdentity = observeIdentity({
    onChange: (snapshot) => {
      analytics.identify({ userId: snapshot.user?.id ?? null });
    },
  });

  return () => {
    stopNavigation();
    stopIdentity();
  };
}
