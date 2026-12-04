import { describe, expect, it } from "vitest";
import { gatewayConfigIdFor } from "./gateway-config-id.ts";

describe("gatewayConfigIdFor", () => {
  it("is stable for the same spec and changes when the spec changes", () => {
    const first = gatewayConfigIdFor({ contents: "openapi: 3.0.3\n" });
    const same = gatewayConfigIdFor({ contents: "openapi: 3.0.3\n" });
    const next = gatewayConfigIdFor({ contents: "openapi: 3.0.3\nsecurity: []\n" });
    expect(first).toBe(same);
    expect(first).toMatch(/^cravfted-v1-[0-9a-f]{8}$/);
    expect(next).not.toBe(first);
  });
});
