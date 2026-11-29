import { describe, expect, it } from "vite-plus/test";
import { sanitizeReturnTo } from "./return-to";

describe("sanitizeReturnTo", () => {
  it("keeps same-origin relative paths, queries, and hashes", () => {
    expect(sanitizeReturnTo({ value: "/dashboard?tab=resumes#latest" })).toBe(
      "/dashboard?tab=resumes#latest",
    );
  });

  it.each([
    undefined,
    "",
    "https://evil.example/phishing",
    "//evil.example/phishing",
    "/\\evil.example",
    "javascript:alert(1)",
  ])("rejects unsafe return destination %s", (value) => {
    expect(sanitizeReturnTo({ value })).toBe("/");
  });
});
