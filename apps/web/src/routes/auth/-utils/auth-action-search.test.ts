import { describe, expect, it } from "vite-plus/test";
import { authActionSearchSchema } from "./auth-action-search";

describe("authActionSearchSchema", () => {
  it("parses a valid email action link", () => {
    expect(
      authActionSearchSchema.parse({
        mode: "resetPassword",
        oobCode: "code-123",
        returnTo: "/dashboard",
      }),
    ).toEqual({ mode: "resetPassword", oobCode: "code-123", returnTo: "/dashboard" });
  });

  it("returns absent values instead of throwing for a bare action URL", () => {
    expect(authActionSearchSchema.parse({})).toEqual({
      mode: undefined,
      oobCode: undefined,
      returnTo: undefined,
    });
  });

  it("returns absent values for malformed params and strips extras", () => {
    expect(
      authActionSearchSchema.parse({ mode: "signIn", oobCode: "", apiKey: "public-key" }),
    ).toEqual({ mode: undefined, oobCode: undefined, returnTo: undefined });
  });
});
