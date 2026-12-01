import { afterEach, describe, expect, it, vi } from "vite-plus/test";

const TOKEN = "opaque-firebase-token";

function tokenResult() {
  return { token: TOKEN, expiresAtMs: Date.now() + 900_000 };
}

describe("sync auth token", () => {
  afterEach(() => {
    vi.doUnmock("@/services/auth");
    vi.resetModules();
  });

  it("caches a Firebase token only for the current user", async () => {
    let userId: string | null = "user-1";
    const getTokenResult = vi.fn(async () => tokenResult());
    vi.doMock("@/services/auth", () => ({
      authService: {
        getSnapshot: () => ({ user: userId ? { id: userId } : null }),
        getTokenResult,
      },
    }));
    const { getSyncAccessToken } = await import("./sync-jwt");

    await expect(getSyncAccessToken()).resolves.toBe(TOKEN);
    await expect(getSyncAccessToken()).resolves.toBe(TOKEN);
    expect(getTokenResult).toHaveBeenCalledTimes(1);

    userId = "user-2";
    await getSyncAccessToken();
    expect(getTokenResult).toHaveBeenCalledTimes(2);
  });

  it("fails closed and clears the cache when signed out", async () => {
    let userId: string | null = "user-1";
    const getTokenResult = vi.fn(async () => tokenResult());
    vi.doMock("@/services/auth", () => ({
      authService: {
        getSnapshot: () => ({ user: userId ? { id: userId } : null }),
        getTokenResult,
      },
    }));
    const { getSyncAccessToken } = await import("./sync-jwt");

    await getSyncAccessToken();
    userId = null;
    await expect(getSyncAccessToken()).resolves.toBeNull();
    expect(getTokenResult).toHaveBeenCalledTimes(1);
  });
});
