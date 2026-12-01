import { describe, expect, it } from "vitest";
import { resumeRow } from "../testing/seed.js";
import { isFullSnapshot } from "./snapshot.js";

const resumeId = "019a3c00-0000-7000-8000-000000000001";
const base = { key: resumeId, type: "update" as const };

describe("isFullSnapshot", () => {
  it("recognizes a collections.resume row (id, timestamps, résumé fields)", () => {
    expect(
      isFullSnapshot({
        ...base,
        payload: resumeRow({
          id: resumeId,
          userId: "u1",
          name: "Ada Lovelace",
        }),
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
