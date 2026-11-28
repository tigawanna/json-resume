// @vitest-environment node
import { describe, expect, it } from "vite-plus/test";
import { normalizeLinkUrl } from "./link-form";

describe("normalizeLinkUrl", () => {
  it("adds https:// and normalizes the address", () => {
    expect(normalizeLinkUrl("github.com/you")).toEqual({
      ok: true,
      url: "https://github.com/you",
    });
    expect(normalizeLinkUrl("  http://Example.com/a ").ok).toBe(true);
  });

  it("rejects script schemes, markup, attributes and junk", () => {
    expect(normalizeLinkUrl("javascript:alert(1)").ok).toBe(false);
    expect(normalizeLinkUrl("data:text/html,<h1>x</h1>").ok).toBe(false);
    expect(normalizeLinkUrl("vbscript:x").ok).toBe(false);
    expect(normalizeLinkUrl("<script>alert(1)</script>").ok).toBe(false);
    expect(normalizeLinkUrl('https://example.com" onmouseover="steal()').ok).toBe(false);
    expect(normalizeLinkUrl("https://example.com/x y").ok).toBe(false);
    expect(normalizeLinkUrl("not a url").ok).toBe(false);
    expect(normalizeLinkUrl("").ok).toBe(false);
  });

  it("allows only http(s) and requires a domain", () => {
    expect(normalizeLinkUrl("ftp://example.com/file").ok).toBe(false);
    expect(normalizeLinkUrl("file:///etc/passwd").ok).toBe(false);
    expect(normalizeLinkUrl("https://localhost").ok).toBe(false);
    expect(normalizeLinkUrl("mailto:ada@example.com").ok).toBe(false);
  });
});
