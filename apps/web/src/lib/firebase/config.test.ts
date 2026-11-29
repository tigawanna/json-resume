import { describe, expect, it } from "vite-plus/test";
import { AUTH_ACTION_PATH, authActionUrl } from "./config";

describe("authActionUrl", () => {
  it("points email action links at the web origin", () => {
    expect(authActionUrl({ origin: "https://example.com" })).toBe(
      `https://example.com${AUTH_ACTION_PATH}`,
    );
  });

  it("strips trailing slashes from the origin", () => {
    expect(authActionUrl({ origin: "http://localhost:3040///" })).toBe(
      `http://localhost:3040${AUTH_ACTION_PATH}`,
    );
  });
});
