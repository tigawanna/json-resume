import { afterEach, describe, expect, it, vi } from "vite-plus/test";

describe("client auth environment", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("defaults to Better Auth without Firebase credentials", async () => {
    vi.stubEnv("VITE_AUTH_PROVIDER", undefined);
    vi.stubEnv("VITE_FIREBASE_API_KEY", "");
    const { clientEnv } = await import("./client-env");
    expect(clientEnv.VITE_AUTH_PROVIDER).toBe("better-auth");
    expect(clientEnv.firebaseConfig).toBeNull();
  });

  it("accepts public Firebase config when Firebase is selected", async () => {
    vi.stubEnv("VITE_AUTH_PROVIDER", "firebase");
    vi.stubEnv("VITE_FIREBASE_API_KEY", "public-api-key");
    vi.stubEnv("VITE_FIREBASE_AUTH_DOMAIN", "example.firebaseapp.com");
    vi.stubEnv("VITE_FIREBASE_PROJECT_ID", "example-project");
    vi.stubEnv("VITE_FIREBASE_APP_ID", "public-app-id");
    const { clientEnv } = await import("./client-env");
    expect(clientEnv.firebaseConfig).toMatchObject({ projectId: "example-project" });
  });

  it("fails closed when Firebase is selected without config", async () => {
    vi.stubEnv("VITE_AUTH_PROVIDER", "firebase");
    vi.stubEnv("VITE_FIREBASE_API_KEY", "");
    await expect(import("./client-env")).rejects.toThrow("Invalid Firebase configuration");
  });
});
