import { afterEach, describe, expect, it, vi } from "vite-plus/test";

function createToken({ subject }: { subject: string }) {
  const payload = Buffer.from(
    JSON.stringify({ sub: subject, exp: Math.floor(Date.now() / 1000) + 900 }),
  ).toString("base64url");
  return `header.${payload}.signature`;
}

describe("sync auth token", () => {
  afterEach(() => {
    vi.doUnmock("@/services/auth");
    vi.resetModules();
  });

  it("caches a token only for the current user", async () => {
    let userId = "user-1";
    const getIdToken = vi.fn(async () => createToken({ subject: userId }));
    vi.doMock("@/services/auth", () => ({
      authService: {
        getSnapshot: () => ({ user: userId ? { id: userId } : null }),
        getIdToken,
      },
    }));
    const { getSyncAccessToken } = await import("./sync-jwt");

    await expect(getSyncAccessToken()).resolves.toContain(".");
    await expect(getSyncAccessToken()).resolves.toContain(".");
    expect(getIdToken).toHaveBeenCalledTimes(1);

    userId = "user-2";
    await getSyncAccessToken();
    expect(getIdToken).toHaveBeenCalledTimes(2);
  });

  it("fails closed and clears the cache when signed out", async () => {
    let userId: string | null = "user-1";
    const getIdToken = vi.fn(async () => createToken({ subject: "user-1" }));
    vi.doMock("@/services/auth", () => ({
      authService: {
        getSnapshot: () => ({ user: userId ? { id: userId } : null }),
        getIdToken,
      },
    }));
    const { getSyncAccessToken } = await import("./sync-jwt");

    await getSyncAccessToken();
    userId = null;
    await expect(getSyncAccessToken()).resolves.toBeNull();
    expect(getIdToken).toHaveBeenCalledTimes(1);
  });
});
