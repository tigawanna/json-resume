import { describe, expect, it } from "vitest";
import { isFullSnapshot } from "./snapshot.js";

const base = { key: "row-1", type: "update" as const, payload: {} };

describe("isFullSnapshot", () => {
  it("recognizes the browser full-row envelope", () => {
    expect(
      isFullSnapshot({
        ...base,
        payload: { id: "row-1", createdAt: 1, updatedAt: 2, name: "Current" },
      }),
    ).toBe(true);
  });

  it("rejects partial updates and deletes", () => {
    expect(isFullSnapshot({ ...base, payload: { id: "row-1", name: "Partial" } })).toBe(false);
    expect(
      isFullSnapshot({
        ...base,
        type: "delete",
        payload: { id: "row-1", createdAt: 1, updatedAt: 2 },
      }),
    ).toBe(false);
  });
});
