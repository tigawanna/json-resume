import type { AnalyticsGateway } from "@/lib/firebase/analytics";
import { type AuthSnapshot, signedOutSnapshot } from "@/services/auth/types";
import { describe, expect, it, vi } from "vite-plus/test";
import { registerAnalytics } from "./register";

function createFakes() {
  let onNavigate: ((navigation: { pathname: string; href: string }) => void) | undefined;
  let onChange: ((snapshot: AuthSnapshot) => void) | undefined;
  const analytics = {
    trackPageView: vi.fn(),
    identify: vi.fn(),
    logError: vi.fn(),
    setEnabled: vi.fn(),
  } satisfies AnalyticsGateway;
  const stopNavigation = vi.fn();
  const stopIdentity = vi.fn();

  const unregister = registerAnalytics({
    analytics,
    observeNavigation: (input) => {
      onNavigate = input.onNavigate;
      return stopNavigation;
    },
    observeIdentity: (input) => {
      onChange = input.onChange;
      return stopIdentity;
    },
  });

  return {
    analytics,
    unregister,
    stopNavigation,
    stopIdentity,
    navigate: (navigation: { pathname: string; href: string }) => onNavigate?.(navigation),
    changeIdentity: (snapshot: AuthSnapshot) => onChange?.(snapshot),
  };
}

describe("analytics registration", () => {
  it("logs a page view for each resolved navigation", () => {
    const { analytics, navigate } = createFakes();
    navigate({ pathname: "/dashboard", href: "https://example.com/dashboard?tab=all" });

    expect(analytics.trackPageView).toHaveBeenCalledWith({
      path: "/dashboard",
      location: "https://example.com/dashboard?tab=all",
    });
  });

  it("logs the current page once when the router resolves it again", () => {
    const { analytics, navigate } = createFakes();
    const navigation = { pathname: "/", href: "https://example.com/" };
    navigate(navigation);
    navigate(navigation);
    navigate({ pathname: "/dashboard", href: "https://example.com/dashboard" });

    expect(analytics.trackPageView).toHaveBeenCalledTimes(2);
    expect(analytics.trackPageView).toHaveBeenLastCalledWith({
      path: "/dashboard",
      location: "https://example.com/dashboard",
    });
  });

  it("sets the Firebase uid and clears it on sign-out", () => {
    const { analytics, changeIdentity } = createFakes();
    const signedIn: AuthSnapshot = {
      ...signedOutSnapshot({ provider: "firebase" }),
      status: "authenticated",
      user: {
        id: "firebase-user-1",
        email: "person@example.com",
        name: "Person",
        image: null,
        emailVerified: true,
        role: null,
      },
    };

    changeIdentity(signedIn);
    changeIdentity(signedOutSnapshot({ provider: "firebase" }));

    expect(analytics.identify).toHaveBeenNthCalledWith(1, { userId: "firebase-user-1" });
    expect(analytics.identify).toHaveBeenNthCalledWith(2, { userId: null });
  });

  it("unsubscribes from both observers", () => {
    const { unregister, stopNavigation, stopIdentity } = createFakes();
    unregister();

    expect(stopNavigation).toHaveBeenCalledOnce();
    expect(stopIdentity).toHaveBeenCalledOnce();
  });
});
