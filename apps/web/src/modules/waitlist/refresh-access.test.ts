import { defaultAuthClaims, signedOutSnapshot } from "@/services/auth/types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  refreshClaims: vi.fn(),
  getSnapshot: vi.fn(),
}));

vi.mock("@/services/auth", () => ({
  authService: {
    refreshClaims: mocks.refreshClaims,
    getSnapshot: mocks.getSnapshot,
  },
}));

import { refreshWaitlistAccess } from "./refresh-access";

function snapshot({ waitlist = false, premium = false } = {}) {
  return {
    ...signedOutSnapshot({ provider: "firebase" }),
    status: "authenticated" as const,
    claims: {
      ...defaultAuthClaims,
      waitlist,
      premium: premium ? ({ source: "waitlist", tier: "pro" } as const) : null,
      entitlements: premium ? ["premium"] : [],
    },
  };
}

describe("refreshWaitlistAccess", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mocks.refreshClaims.mockReset();
    mocks.getSnapshot.mockReset();
    mocks.refreshClaims.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("stops after the first refresh that projects waitlist access", async () => {
    mocks.getSnapshot.mockReturnValue(snapshot({ waitlist: true }));

    await refreshWaitlistAccess();

    expect(mocks.refreshClaims).toHaveBeenCalledTimes(1);
  });

  it("retries until premium claims land after a delayed token mint", async () => {
    mocks.getSnapshot
      .mockReturnValueOnce(snapshot())
      .mockReturnValueOnce(snapshot())
      .mockReturnValueOnce(snapshot({ premium: true }));

    const pending = refreshWaitlistAccess();
    await vi.runAllTimersAsync();
    await pending;

    expect(mocks.refreshClaims).toHaveBeenCalledTimes(3);
  });
});
