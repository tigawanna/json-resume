import { Button } from "@/components/ui/button";
import { clientEnv } from "@/lib/env/client-env";
import {
  chooseAnalyticsConsent,
  closeConsentSettings,
  getConsentState,
  getServerConsentState,
  revealConsentBanner,
  subscribeConsent,
} from "@/modules/analytics/consent";
import { Link } from "@tanstack/react-router";
import { useEffect, useSyncExternalStore } from "react";

export function AnalyticsConsentBanner() {
  const state = useSyncExternalStore(subscribeConsent, getConsentState, getServerConsentState);

  useEffect(() => {
    revealConsentBanner();
  }, []);

  if (clientEnv.VITE_FIREBASE_ANALYTICS_ENABLED !== "true" || !state.bannerOpen) return null;

  return (
    <div
      role="dialog"
      aria-labelledby="analytics-consent-title"
      aria-describedby="analytics-consent-copy"
      data-test="analytics-consent-banner"
      className="fixed inset-x-0 bottom-0 z-60 border-t border-border/60 bg-base-100/95 px-4 py-4 shadow-lg backdrop-blur-md sm:px-6"
    >
      <div className="mx-auto flex max-w-5xl flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p id="analytics-consent-title" className="text-sm font-medium">
            Cookies and analytics
          </p>
          <p
            id="analytics-consent-copy"
            className="mt-1 max-w-[70ch] text-xs leading-relaxed text-muted-foreground"
          >
            With your permission we use Firebase Analytics to count page views and coarse error
            signals — never résumé content or prompts. Read the{" "}
            <Link to="/privacy" className="underline underline-offset-4">
              privacy policy
            </Link>
            .
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {state.choice ? (
            <Button variant="ghost" size="sm" onClick={closeConsentSettings}>
              Close
            </Button>
          ) : null}
          <Button
            variant="outline"
            size="sm"
            data-test="analytics-decline"
            onClick={() => chooseAnalyticsConsent({ consent: "declined" })}
          >
            Decline
          </Button>
          <Button
            size="sm"
            data-test="analytics-accept"
            onClick={() => chooseAnalyticsConsent({ consent: "accepted" })}
          >
            Accept analytics
          </Button>
        </div>
      </div>
    </div>
  );
}
