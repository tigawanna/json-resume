import { describe, expect, it } from "vitest";
import { hasUnanchoredPartial, safeCheckpoint } from "./checkpoint.js";
import type { SquashableEvent } from "@repo/isomorphic/sync/squash-plan";

function event({
  order,
  type = "update",
  at = 0,
  snapshot = false,
  pinned = false,
  collectionId = "resume",
}: {
  order: number;
  type?: SquashableEvent["type"];
  at?: number;
  snapshot?: boolean;
  pinned?: boolean;
  collectionId?: string;
}): SquashableEvent {
  return { collectionId, key: "row-1", order, type, at, snapshot, pinned };
}

describe("safeCheckpoint", () => {
  it("advances only through expired events", () => {
    expect(
      safeCheckpoint({
        events: [event({ order: 1 }), event({ order: 2, at: 2_000, snapshot: true })],
        before: 1_000,
        current: 0,
      }),
    ).toBe(1);
  });

  it("stops before a partial suffix with no loaded anchor", () => {
    const events = [event({ order: 4, type: "update" })];
    expect(hasUnanchoredPartial(events)).toBe(true);
    expect(safeCheckpoint({ events, before: 1_000, current: 3 })).toBe(3);
  });

  it("advances across a suffix that contains a full anchor", () => {
    expect(
      safeCheckpoint({
        events: [event({ order: 4, type: "update" }), event({ order: 5, snapshot: true })],
        before: 1_000,
        current: 3,
      }),
    ).toBe(5);
  });

  it("stops before an expired pinned event", () => {
    expect(
      safeCheckpoint({
        events: [
          event({ order: 1, snapshot: true }),
          event({ order: 2, pinned: true, collectionId: "__sync_reset__" }),
          event({ order: 3, snapshot: true }),
        ],
        before: 1_000,
        current: 0,
      }),
    ).toBe(1);
  });
});
