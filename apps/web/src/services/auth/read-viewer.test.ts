// @vitest-environment jsdom
import { describe, expect, it, vi } from "vite-plus/test";
import { waitForAuthUser } from "./read-viewer";
import { defaultAuthClaims, type AuthSnapshot } from "./types";

function sessionSnapshot(): AuthSnapshot {
  return {
    provider: "firebase",
    status: "authenticated",
    user: {
      id: "firebase-user-1",
      email: "person@example.com",
      name: "Person",
      image: null,
      emailVerified: true,
      createdAt: "Wed, 01 Jan 2026 00:00:00 GMT",
      role: "admin",
    },
    claims: { ...defaultAuthClaims, appRole: "admin" },
    error: null,
  };
}

function observeOf({ snapshot, emit }: { snapshot: AuthSnapshot; emit?: "sync" | "async" }) {
  return {
    observe: vi.fn(({ onChange }: { onChange: (value: AuthSnapshot) => void }) => {
      if (emit === "sync") onChange(snapshot);
      else queueMicrotask(() => onChange(snapshot));
      return () => {};
    }),
  };
}

describe("waitForAuthUser", () => {
  it("returns the Firebase user once the session is ready", async () => {
    await expect(waitForAuthUser(observeOf({ snapshot: sessionSnapshot() }))).resolves.toEqual(
      sessionSnapshot().user,
    );
  });

  it("returns null when signed out", async () => {
    const snapshot: AuthSnapshot = {
      ...sessionSnapshot(),
      status: "unauthenticated",
      user: null,
    };
    await expect(waitForAuthUser(observeOf({ snapshot }))).resolves.toBeNull();
  });

  it("handles a subscriber that fires before observe() returns", async () => {
    await expect(
      waitForAuthUser(observeOf({ snapshot: sessionSnapshot(), emit: "sync" })),
    ).resolves.toEqual(sessionSnapshot().user);
  });
});
