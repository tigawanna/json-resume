import { describe, expect, it, vi } from "vite-plus/test";
import { nestAiSseOptions } from "./ai-sse";

vi.mock("@/services/auth", () => ({
  authService: { getIdToken: vi.fn(async () => "firebase-token") },
}));

describe("nestAiSseOptions", () => {
  it("attaches a Firebase bearer for Gateway SSE", async () => {
    const options = await nestAiSseOptions();
    expect(options.credentials).toBe("include");
    expect(options.headers).toMatchObject({ Authorization: "Bearer firebase-token" });
  });
});
