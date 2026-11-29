import { afterEach, describe, expect, it, vi } from "vite-plus/test";

describe("client auth environment", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("defaults to Better Auth", async () => {
    vi.stubEnv("VITE_AUTH_PROVIDER", undefined);
    vi.stubEnv("VITE_NEST_API_URL", "http://localhost:5040");
    const { clientEnv } = await import("./client-env");
    expect(clientEnv.VITE_AUTH_PROVIDER).toBe("better-auth");
  });

  it("accepts Firebase as the auth provider", async () => {
    vi.stubEnv("VITE_AUTH_PROVIDER", "firebase");
    vi.stubEnv("VITE_NEST_API_URL", "http://localhost:5040");
    const { clientEnv } = await import("./client-env");
    expect(clientEnv.VITE_AUTH_PROVIDER).toBe("firebase");
  });

  it("fails when the Nest API URL is missing", async () => {
    vi.stubEnv("VITE_NEST_API_URL", "");
    await expect(import("./client-env")).rejects.toThrow("VITE_NEST_API_URL is required");
  });
});
