import type { FirebaseAuthEvent, FirebaseAuthGateway, FirebaseSession } from "@/lib/firebase/auth";
import { describe, expect, it, vi } from "vite-plus/test";
import { createFirebaseAdapter } from "./adapter";

const session: FirebaseSession = {
  user: {
    uid: "firebase-user-1",
    email: "person@example.com",
    displayName: "Person",
    photoURL: null,
    emailVerified: true,
    createdAt: "Wed, 01 Jan 2026 00:00:00 GMT",
  },
  claims: {
    entitlements: ["premium"],
    premium: { source: "waitlist", tier: "pro" },
    waitlist: true,
    creditsAvailable: true,
    claimVersion: 3,
    appRole: "admin",
  },
};

function createGateway() {
  let emit: ((event: FirebaseAuthEvent) => void) | undefined;
  const gateway = {
    observe: vi.fn(({ onChange }: { onChange: (event: FirebaseAuthEvent) => void }) => {
      emit = onChange;
      return () => {
        emit = undefined;
      };
    }),
    getCurrentSession: vi.fn(async (): Promise<FirebaseSession | null> => session),
    signInWithPassword: vi.fn(async () => session),
    signUpWithPassword: vi.fn(async () => session),
    signInWithOAuth: vi.fn(async () => session),
    requestPasswordReset: vi.fn(async () => undefined),
    confirmPasswordReset: vi.fn(async () => undefined),
    sendEmailVerification: vi.fn(async () => undefined),
    applyEmailVerification: vi.fn(async () => undefined),
    reloadUser: vi.fn(async () => session),
    getIdToken: vi.fn(async () => "firebase-id-token"),
    getTokenResult: vi.fn(async () => ({
      token: "firebase-id-token",
      expiresAtMs: Date.now() + 900_000,
    })),
    refreshClaims: vi.fn(async () => session),
    signOut: vi.fn(async () => undefined),
    deleteAccount: vi.fn(async () => undefined),
  } satisfies FirebaseAuthGateway;
  return { gateway, emitEvent: (event: FirebaseAuthEvent) => emit?.(event) };
}

describe("Firebase adapter", () => {
  it("maps Firebase identity and custom claims", async () => {
    const { gateway } = createGateway();
    const adapter = createFirebaseAdapter({ gateway });
    await adapter.signInWithPassword({ email: "person@example.com", password: "secret" });

    expect(adapter.getSnapshot()).toMatchObject({
      status: "authenticated",
      user: { id: "firebase-user-1", email: "person@example.com" },
      claims: {
        entitlements: ["premium"],
        premium: { source: "waitlist", tier: "pro" },
        waitlist: true,
        creditsAvailable: true,
        claimVersion: 3,
        appRole: "admin",
      },
    });
  });

  it("forwards forced token refresh", async () => {
    const { gateway } = createGateway();
    const adapter = createFirebaseAdapter({ gateway });
    await expect(adapter.getIdToken({ forceRefresh: true })).resolves.toBe("firebase-id-token");
    expect(gateway.getIdToken).toHaveBeenCalledWith({ forceRefresh: true });
  });

  it("reacts to token changes and sign-out", async () => {
    const { gateway, emitEvent } = createGateway();
    const adapter = createFirebaseAdapter({ gateway });
    const onChange = vi.fn();
    const unsubscribe = adapter.observe({ onChange });

    emitEvent({ session, error: null });
    expect(adapter.getSnapshot().status).toBe("authenticated");
    emitEvent({ session: null, error: null });
    expect(adapter.getSnapshot().status).toBe("unauthenticated");
    expect(onChange).toHaveBeenCalled();
    unsubscribe();
  });

  it("fails closed with an error when the initial session read rejects", async () => {
    const { gateway } = createGateway();
    gateway.getCurrentSession.mockRejectedValueOnce({
      code: "auth/network-request-failed",
      message: "Network unavailable",
    });
    const adapter = createFirebaseAdapter({ gateway });
    adapter.observe({ onChange: vi.fn() });

    await vi.waitFor(() => {
      expect(adapter.getSnapshot()).toMatchObject({
        status: "unauthenticated",
        user: null,
        error: { code: "auth/network-request-failed" },
      });
    });
  });

  it("clears an authenticated session when a token read emits an error", async () => {
    const { gateway, emitEvent } = createGateway();
    const adapter = createFirebaseAdapter({ gateway });
    const unsubscribe = adapter.observe({ onChange: vi.fn() });
    await adapter.signInWithPassword({ email: "person@example.com", password: "secret" });

    emitEvent({ session: null, error: new Error("Token read failed") });

    expect(adapter.getSnapshot()).toMatchObject({
      status: "unauthenticated",
      user: null,
      error: { name: "AuthError", message: "Token read failed" },
    });
    unsubscribe();
  });

  it("forwards Google sign-in to the gateway", async () => {
    const { gateway } = createGateway();
    const adapter = createFirebaseAdapter({ gateway });
    await adapter.signInWithOAuth({ provider: "google", returnTo: "/dashboard" });

    expect(gateway.signInWithOAuth).toHaveBeenCalledWith({ provider: "google" });
    expect(adapter.getSnapshot().status).toBe("authenticated");
  });

  it("ignores a stale signed-out hydrate after Google sign-in", async () => {
    const { gateway } = createGateway();
    let finishHydrate: (value: FirebaseSession | null) => void = () => {};
    gateway.getCurrentSession.mockImplementation(
      () =>
        new Promise<FirebaseSession | null>((resolve) => {
          finishHydrate = resolve;
        }),
    );
    const adapter = createFirebaseAdapter({ gateway });
    adapter.observe({ onChange: vi.fn() });
    await adapter.signInWithOAuth({ provider: "google", returnTo: "/dashboard" });
    finishHydrate(null);
    await Promise.resolve();

    expect(adapter.getSnapshot().status).toBe("authenticated");
  });

  it("does not let a later observer hydrate away a successful Google session", async () => {
    const { gateway } = createGateway();
    gateway.getCurrentSession.mockResolvedValue(null);
    const adapter = createFirebaseAdapter({ gateway });
    adapter.observe({ onChange: vi.fn() });
    await adapter.signInWithOAuth({ provider: "google", returnTo: "/dashboard" });

    const later = vi.fn();
    adapter.observe({ onChange: later });
    await Promise.resolve();

    expect(gateway.getCurrentSession).toHaveBeenCalledTimes(1);
    expect(adapter.getSnapshot().status).toBe("authenticated");
    expect(later).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "authenticated",
        user: expect.objectContaining({ id: "firebase-user-1" }),
      }),
    );
  });

  it("forwards password reset and email verification", async () => {
    const { gateway } = createGateway();
    const adapter = createFirebaseAdapter({ gateway });
    await adapter.requestPasswordReset({ email: "person@example.com" });
    await adapter.confirmPasswordReset({ oobCode: "code", newPassword: "new-secret" });
    await adapter.sendEmailVerification();

    expect(gateway.requestPasswordReset).toHaveBeenCalledWith({ email: "person@example.com" });
    expect(gateway.confirmPasswordReset).toHaveBeenCalledWith({
      oobCode: "code",
      newPassword: "new-secret",
    });
    expect(gateway.sendEmailVerification).toHaveBeenCalledWith();
  });

  it("refreshes the snapshot after applying a verification code", async () => {
    const { gateway } = createGateway();
    gateway.reloadUser.mockResolvedValueOnce({
      ...session,
      user: { ...session.user, emailVerified: true },
    });
    const adapter = createFirebaseAdapter({ gateway });
    await adapter.applyEmailVerification({ oobCode: "verify-code" });

    expect(gateway.applyEmailVerification).toHaveBeenCalledWith({ oobCode: "verify-code" });
    expect(gateway.reloadUser).toHaveBeenCalled();
    expect(adapter.getSnapshot().user?.emailVerified).toBe(true);
  });

  it("normalizes Firebase errors", async () => {
    const { gateway } = createGateway();
    gateway.signInWithPassword.mockRejectedValueOnce({
      code: "auth/invalid-credential",
      message: "Invalid credentials",
    });
    const adapter = createFirebaseAdapter({ gateway });

    await expect(
      adapter.signInWithPassword({ email: "person@example.com", password: "wrong" }),
    ).rejects.toMatchObject({
      code: "auth/invalid-credential",
      message: "The email or password is incorrect.",
    });
  });
});
