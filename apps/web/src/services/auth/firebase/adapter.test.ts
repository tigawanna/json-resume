import { describe, expect, it, vi } from "vite-plus/test";
import type { FirebaseAuthEvent, FirebaseAuthGateway, FirebaseSession } from "@/lib/firebase/auth";
import { createFirebaseAdapter } from "./adapter";

const session: FirebaseSession = {
  user: {
    uid: "firebase-user-1",
    email: "person@example.com",
    displayName: "Person",
    photoURL: null,
    emailVerified: true,
  },
  claims: { entitlements: ["premium"], appRole: "admin" },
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
    getCurrentSession: vi.fn(async () => session),
    signInWithPassword: vi.fn(async () => session),
    signUpWithPassword: vi.fn(async () => session),
    signInWithOAuth: vi.fn(async () => session),
    getIdToken: vi.fn(async () => "firebase-id-token"),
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
      claims: { entitlements: ["premium"], appRole: "admin" },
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

  it("normalizes Firebase errors", async () => {
    const { gateway } = createGateway();
    gateway.signInWithPassword.mockRejectedValueOnce({
      code: "auth/invalid-credential",
      message: "Invalid credentials",
    });
    const adapter = createFirebaseAdapter({ gateway });

    await expect(
      adapter.signInWithPassword({ email: "person@example.com", password: "wrong" }),
    ).rejects.toMatchObject({ code: "auth/invalid-credential", message: "Invalid credentials" });
  });
});
