import { describe, expect, it, vi } from "vite-plus/test";
import { createBetterAuthAdapter } from "./adapter";
import type { BetterAuthGateway } from "./gateway";

const session = {
  user: {
    id: "user-1",
    email: "person@example.com",
    name: "Person",
    image: null,
    emailVerified: true,
    role: "admin",
  },
};

function createGateway() {
  return {
    getSession: vi.fn(async () => ({ data: session, error: null })),
    signInWithPassword: vi.fn<BetterAuthGateway["signInWithPassword"]>(async () => ({
      data: session,
      error: null,
    })),
    signUpWithPassword: vi.fn(async () => ({ data: session, error: null })),
    signInWithOAuth: vi.fn(async () => ({
      data: { url: "https://app.example/auth" },
      error: null,
    })),
    listenForSessionChanges: vi.fn(() => () => undefined),
    getAccessToken: vi.fn(async () => "better-auth-token"),
    signOut: vi.fn(async () => undefined),
    deleteAccount: vi.fn(async () => undefined),
  } satisfies BetterAuthGateway;
}

describe("Better Auth adapter", () => {
  it("loads a normalized session through the port", async () => {
    const adapter = createBetterAuthAdapter({ gateway: createGateway() });
    const onChange = vi.fn();
    const unsubscribe = adapter.observe({ onChange });

    await vi.waitFor(() => expect(adapter.getSnapshot().status).toBe("authenticated"));
    expect(adapter.getSnapshot().user).toEqual({
      id: "user-1",
      email: "person@example.com",
      name: "Person",
      image: null,
      emailVerified: true,
    });
    expect(adapter.getSnapshot().claims.appRole).toBe("admin");
    expect(onChange).toHaveBeenCalled();
    unsubscribe();
  });

  it("returns OAuth redirects without exposing provider response shapes", async () => {
    const adapter = createBetterAuthAdapter({ gateway: createGateway() });
    await expect(
      adapter.signInWithOAuth({ provider: "github", returnTo: "/dashboard" }),
    ).resolves.toEqual({ user: null, redirectUrl: "https://app.example/auth" });
  });

  it("normalizes provider errors", async () => {
    const gateway = createGateway();
    gateway.signInWithPassword.mockResolvedValueOnce({
      data: null,
      error: { code: "INVALID_PASSWORD", message: "Invalid password" },
    });
    const adapter = createBetterAuthAdapter({ gateway });

    await expect(
      adapter.signInWithPassword({ email: "person@example.com", password: "wrong" }),
    ).rejects.toMatchObject({ code: "INVALID_PASSWORD", message: "Invalid password" });
  });

  it("retrieves tokens and clears the snapshot after sign-out", async () => {
    const adapter = createBetterAuthAdapter({ gateway: createGateway() });
    await expect(adapter.getIdToken()).resolves.toBe("better-auth-token");
    await adapter.signOut();
    expect(adapter.getSnapshot()).toMatchObject({ status: "unauthenticated", user: null });
  });
});
