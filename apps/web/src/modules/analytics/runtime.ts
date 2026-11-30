import { clientEnv } from "@/lib/env/client-env";
import type { AnalyticsGateway } from "@/lib/firebase/analytics";
import { firebaseConfig } from "@/lib/firebase/config";
import { authService } from "@/services/auth";
import type { AnyRouter } from "@tanstack/react-router";

import { readAnalyticsConsent, subscribeConsent } from "./consent";
import { registerErrorSignals } from "./error-signals";
import { registerAnalytics } from "./register";

let started = false;
let generation = 0;
let gateway: AnalyticsGateway | null = null;
let stopWiring: (() => void) | null = null;

/** Start analytics once consent allows it; react to later consent changes. */
export function startAnalyticsRuntime({ router }: { router: AnyRouter }): void {
  if (started || typeof window === "undefined") return;
  started = true;
  subscribeConsent(() => {
    void syncAnalytics({ router });
  });
  void syncAnalytics({ router });
}

async function syncAnalytics({ router }: { router: AnyRouter }): Promise<void> {
  const version = ++generation;
  const allowed =
    clientEnv.VITE_FIREBASE_ANALYTICS_ENABLED === "true" && readAnalyticsConsent() === "accepted";

  if (!allowed) {
    stopWiring?.();
    stopWiring = null;
    gateway?.setEnabled({ enabled: false });
    return;
  }
  if (stopWiring) {
    gateway?.setEnabled({ enabled: true });
    return;
  }

  const { createFirebaseAnalyticsGateway } = await import("@/lib/firebase/analytics");
  // Consent may have changed while the SDK was loading.
  if (version !== generation) return;

  gateway = createFirebaseAnalyticsGateway({ config: firebaseConfig });
  gateway.setEnabled({ enabled: true });
  const stops = [
    registerAnalytics({
      analytics: gateway,
      observeNavigation: ({ onNavigate }) => {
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
    }),
    registerErrorSignals({
      analytics: gateway,
      getScreenName: () => router.state.matches.at(-1)?.routeId ?? "unknown",
    }),
  ];
  stopWiring = () => {
    for (const stop of stops) stop();
  };
}
