import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  getAuth: vi.fn(),
  getIdToken: vi.fn(),
  getIdTokenResult: vi.fn(),
  user: {
    uid: "firebase-user-1",
    email: "person@example.com",
    displayName: "Person",
    photoURL: null,
    emailVerified: true,
    metadata: { creationTime: "Wed, 01 Jan 2026 00:00:00 GMT" },
  },
}));

vi.mock("@firebase/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@firebase/auth")>();
  return {
    ...actual,
    getAuth: mocks.getAuth,
    getIdToken: mocks.getIdToken,
    getIdTokenResult: mocks.getIdTokenResult,
  };
});

vi.mock("./app", () => ({ getFirebaseApp: vi.fn(() => ({ name: "test-app" })) }));

import { createFirebaseAuthGateway } from "./auth";
import { FirebaseConfig } from "./config";

const config: FirebaseConfig = {
  apiKey: "test-key",
  authDomain: "example.firebaseapp.com",
  projectId: "test-project",
  storageBucket: "test-project.appspot.com",
  messagingSenderId: "1",
  appId: "test-app",
  measurementId: "test-measurement",
};

describe("Firebase claim refresh", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("window", {});
    mocks.getAuth.mockReturnValue({
      currentUser: mocks.user,
      authStateReady: vi.fn(async () => undefined),
    });
    mocks.getIdToken.mockResolvedValue("fresh-id-token");
    mocks.getIdTokenResult.mockResolvedValue({
      claims: { entitlements: ["premium"], claimVersion: 4 },
    });
  });

  it("forces a new ID token before reading the refreshed session", async () => {
    const gateway = createFirebaseAuthGateway({ config });

    const session = await gateway.refreshClaims();

    expect(mocks.getIdToken).toHaveBeenCalledWith(mocks.user, true);
    expect(mocks.getIdTokenResult).toHaveBeenCalledWith(mocks.user);
    expect(mocks.getIdToken.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.getIdTokenResult.mock.invocationCallOrder[0] ?? 0,
    );
    expect(session?.claims).toEqual({ entitlements: ["premium"], claimVersion: 4 });
  });

  it("waits for authStateReady before reading the current session", async () => {
    const authStateReady = vi.fn(async () => undefined);
    mocks.getAuth.mockReturnValue({
      currentUser: mocks.user,
      authStateReady,
    });
    const gateway = createFirebaseAuthGateway({ config });

    await gateway.getCurrentSession();

    expect(authStateReady).toHaveBeenCalled();
    expect(mocks.getIdTokenResult).toHaveBeenCalledWith(mocks.user);
  });

  it("does not read claims without an authenticated user", async () => {
    mocks.getAuth.mockReturnValue({
      currentUser: null,
      authStateReady: vi.fn(async () => undefined),
    });
    const gateway = createFirebaseAuthGateway({ config });

    await expect(gateway.refreshClaims()).resolves.toBeNull();
    expect(mocks.getIdToken).not.toHaveBeenCalled();
    expect(mocks.getIdTokenResult).not.toHaveBeenCalled();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });
});
