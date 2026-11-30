import { afterEach, describe, expect, it, vi } from "vite-plus/test";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("analytics consent", () => {
  it("stores a choice and lets the banner be reopened", async () => {
    const store = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => {
          store.set(key, value);
        },
      },
    });
    vi.resetModules();
    const consent = await import("./consent");

    expect(consent.readAnalyticsConsent()).toBeNull();
    const listener = vi.fn();
    const unsubscribe = consent.subscribeConsent(listener);

    consent.revealConsentBanner();
    expect(consent.getConsentState().bannerOpen).toBe(true);

    consent.chooseAnalyticsConsent({ consent: "accepted" });
    expect(consent.readAnalyticsConsent()).toBe("accepted");
    expect(consent.getConsentState().bannerOpen).toBe(false);
    expect(store.get("cravfted.analytics-consent")).toBe("accepted");

    consent.openConsentSettings();
    expect(consent.getConsentState().bannerOpen).toBe(true);
    expect(consent.readAnalyticsConsent()).toBe("accepted");
    consent.closeConsentSettings();
    expect(consent.getConsentState().bannerOpen).toBe(false);

    consent.chooseAnalyticsConsent({ consent: "declined" });
    expect(store.get("cravfted.analytics-consent")).toBe("declined");
    expect(listener).toHaveBeenCalled();

    unsubscribe();
  });
});
