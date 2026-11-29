import { describe, expect, it } from "vite-plus/test";
import { createAuthService } from ".";
import type { AuthPort, AuthProvider } from "./port";

function stubPort(provider: AuthProvider): AuthPort {
  const snapshot = {
    provider,
    status: "unauthenticated" as const,
    user: null,
    claims: { entitlements: [], appRole: null },
    error: null,
  };
  return {
    provider,
    getSnapshot: () => snapshot,
    getServerSnapshot: () => snapshot,
    observe: () => () => undefined,
    signInWithPassword: async () => ({ user: null, redirectUrl: null }),
    signUpWithPassword: async () => ({ user: null, redirectUrl: null }),
    signInWithOAuth: async () => ({ user: null, redirectUrl: null }),
    signOut: async () => undefined,
    getIdToken: async () => null,
    refreshClaims: async () => undefined,
    deleteAccount: async () => undefined,
  };
}

describe("auth service selection", () => {
  it("uses Better Auth by default", () => {
    const betterAuth = stubPort("better-auth");
    expect(createAuthService({ provider: "better-auth", betterAuth, firebase: null })).toBe(
      betterAuth,
    );
  });

  it("selects Firebase only when configured", () => {
    const firebase = stubPort("firebase");
    expect(
      createAuthService({ provider: "firebase", betterAuth: stubPort("better-auth"), firebase }),
    ).toBe(firebase);
  });

  it("fails closed when Firebase configuration is missing", () => {
    expect(() =>
      createAuthService({
        provider: "firebase",
        betterAuth: stubPort("better-auth"),
        firebase: null,
      }),
    ).toThrow("Firebase Auth is selected");
  });
});
