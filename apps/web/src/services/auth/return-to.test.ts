import { describe, expect, it } from "vite-plus/test";
import { hrefFromRouterLocation, returnToNavigate, sanitizeReturnTo } from "./return-to";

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

describe("returnToNavigate", () => {
  it("splits the fragment so post-login navigation can restore the section", () => {
    expect(returnToNavigate({ value: "/profile#waitlist" })).toEqual({
      to: "/profile",
      hash: "waitlist",
    });
  });
});

describe("hrefFromRouterLocation", () => {
  it("rebuilds a relative href including the hash", () => {
    expect(hrefFromRouterLocation({ pathname: "/profile", searchStr: "", hash: "waitlist" })).toBe(
      "/profile#waitlist",
    );
  });
});
