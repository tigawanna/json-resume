// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { AuthError, defaultAuthClaims, type AuthSnapshot } from "./types";

vi.mock("@/lib/env/client-env", () => ({ NEST_API_ORIGIN: "https://nest.example.com" }));
vi.mock("@/services/nest/generated/.kubb/client", () => ({
  client: { setConfig: vi.fn() },
}));
vi.mock("@/services/nest/generated/clients/auth/viewerControllerViewer", () => ({
  viewerControllerViewer: vi.fn(),
}));

import { viewerControllerViewer } from "@/services/nest/generated/clients/auth/viewerControllerViewer";
import { readAuthViewer } from "./read-viewer";

const nestUser = {
  id: "app-user-1",
  name: "Person",
  email: "person@example.com",
  emailVerified: true,
  image: null,
  role: "user",
  banned: null,
  banReason: null,
  banExpires: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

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
    },
    claims: defaultAuthClaims,
    error: null,
  };
}

function services({ snapshot = sessionSnapshot() }: { snapshot?: AuthSnapshot } = {}) {
  return {
    getIdToken: vi.fn(async () => "id-token"),
    observe: vi.fn(({ onChange }: { onChange: (value: AuthSnapshot) => void }) => {
      // The Firebase adapter emits after hydrating, never synchronously.
      queueMicrotask(() => onChange(snapshot));
      return () => {};
    }),
  };
}

describe("readAuthViewer", () => {
  beforeEach(() => {
    vi.mocked(viewerControllerViewer).mockReset();
  });

  it("throws a typed error when Nest is unreachable", async () => {
    vi.mocked(viewerControllerViewer).mockRejectedValueOnce(new TypeError("Failed to fetch"));

    await expect(readAuthViewer(services())).rejects.toMatchObject({
      name: "AuthError",
      code: "VIEWER_UNAVAILABLE",
    });
  });

  it("throws a typed error when the Firebase session has an error", async () => {
    const snapshot = { ...sessionSnapshot(), error: new Error("session failed") } as AuthSnapshot;

    await expect(readAuthViewer(services({ snapshot }))).rejects.toBeInstanceOf(AuthError);
    expect(viewerControllerViewer).not.toHaveBeenCalled();
  });

  it("returns null without calling Nest when signed out", async () => {
    const snapshot = {
      ...sessionSnapshot(),
      status: "unauthenticated",
      user: null,
    } as AuthSnapshot;

    await expect(readAuthViewer(services({ snapshot }))).resolves.toBeNull();
    expect(viewerControllerViewer).not.toHaveBeenCalled();
  });

  it("maps a successful Nest viewer response", async () => {
    vi.mocked(viewerControllerViewer).mockResolvedValueOnce({ user: nestUser });

    await expect(readAuthViewer(services())).resolves.toEqual({
      id: "app-user-1",
      name: "Person",
      email: "person@example.com",
      emailVerified: true,
      image: null,
      role: "user",
      banned: null,
      banReason: null,
      banExpires: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
  });
});
