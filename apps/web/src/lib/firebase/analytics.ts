import {
  type Analytics,
  getAnalytics,
  logEvent,
  setAnalyticsCollectionEnabled,
  setUserId,
} from "@firebase/analytics";
import { getFirebaseApp } from "./app";
import type { FirebaseConfig } from "./config";

export interface AnalyticsGateway {
  /** Log a GA4 `page_view` for an SPA navigation. */
  trackPageView(input: { path: string; location: string }): void;
  /** Attach the Firebase uid to later events; `null` clears it on sign-out. */
  identify(input: { userId: string | null }): void;
  /** Log a coarse error signal for volume tracking; never send PII here. */
  logError(input: { screenName: string; errorType: string; message: string }): void;
  /** Turn collection on or off without tearing down the SDK instance. */
  setEnabled(input: { enabled: boolean }): void;
}

/**
 * Browser-only SDK wrapper. Initialization stays lazy so SSR and unsupported
 * browsers never load the Analytics SDK or surface an error to the user.
 */
export function createFirebaseAnalyticsGateway({
  config,
}: {
  config: FirebaseConfig;
}): AnalyticsGateway {
  let instance: Analytics | null | undefined;

  const current = (): Analytics | null => {
    if (instance !== undefined) return instance;
    if (typeof window === "undefined") {
      instance = null;
      return instance;
    }
    try {
      instance = getAnalytics(getFirebaseApp({ config }));
    } catch {
      // Unsupported browser or blocked storage: analytics is optional.
      instance = null;
    }
    return instance;
  };

  return {
    trackPageView({ path, location }) {
      const analytics = current();
      if (!analytics) return;
      logEvent(analytics, "page_view", { page_path: path, page_location: location });
    },
    identify({ userId }) {
      const analytics = current();
      if (!analytics) return;
      setUserId(analytics, userId);
    },
    logError({ screenName, errorType, message }) {
      const analytics = current();
      if (!analytics) return;
      logEvent(analytics, "app_error", {
        screen_name: screenName.slice(0, 100),
        error_type: errorType.slice(0, 100),
        error_msg: message.slice(0, 100),
      });
    },
    setEnabled({ enabled }) {
      const analytics = current();
      if (!analytics) return;
      setAnalyticsCollectionEnabled(analytics, enabled);
    },
  };
}
