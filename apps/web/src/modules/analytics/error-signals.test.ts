import { describe, expect, it, vi } from "vite-plus/test";
import type { AnalyticsGateway } from "@/lib/firebase/analytics";
import { buildErrorSignal, registerErrorSignals, reportRenderError } from "./error-signals";

describe("buildErrorSignal", () => {
  it("scrubs emails, URLs, query values, and opaque ids", () => {
    const signal = buildErrorSignal({
      screenName: "/resumes/$resumeId",
      errorType: "promise_rejection",
      reason: new Error(
        "Failed for user@example.com at https://example.com/r?token=abc123 (uid 550e8400-e29b-41d4-a716-446655440000)",
      ),
    });

    expect(signal).toEqual({
      screenName: "/resumes/$resumeId",
      errorType: "promise_rejection",
      message: "Failed for EMAIL at URL (uid ID)",
    });
  });

  it("uses a coarse label for non-Error reasons and truncates long text", () => {
    expect(
      buildErrorSignal({
        screenName: "/",
        errorType: "render_error",
        reason: { status: 500 },
      })?.message,
    ).toBe("Non-Error rejection");

    expect(
      buildErrorSignal({
        screenName: "/",
        errorType: "uncaught_error",
        reason: "error detail ".repeat(20),
      })?.message,
    ).toHaveLength(100);
  });
});

describe("error signal registration", () => {
  it("forwards render errors only while registered", () => {
    const analytics = {
      trackPageView: vi.fn(),
      identify: vi.fn(),
      logError: vi.fn(),
      setEnabled: vi.fn(),
    } satisfies AnalyticsGateway;
    const unregister = registerErrorSignals({ analytics, getScreenName: () => "/dashboard" });

    reportRenderError({ error: new Error("render failed") });
    expect(analytics.logError).toHaveBeenCalledWith({
      screenName: "/dashboard",
      errorType: "render_error",
      message: "render failed",
    });

    unregister();
    reportRenderError({ error: new Error("after unregister") });
    expect(analytics.logError).toHaveBeenCalledTimes(1);
  });
});
