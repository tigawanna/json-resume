import { describe, expect, it } from "vitest";
import { planSquash, type SquashableEvent } from "./squash-plan.js";

const before = 1_000;

function event({
  order,
  type,
  at = 0,
  snapshot = false,
}: {
  order: number;
  type: SquashableEvent["type"];
  at?: number;
  snapshot?: boolean;
}): SquashableEvent {
  return { collectionId: "resume", key: "row-1", type, order, at, snapshot };
}

describe("planSquash", () => {
  it("keeps a full insert and later partial updates", () => {
    const result = planSquash(
      [event({ order: 1, type: "insert" }), event({ order: 2, type: "update" })],
      {
        before,
      },
    );
    expect(result.remove).toEqual([]);
  });

  it("removes history before a newer full insert", () => {
    const result = planSquash(
      [
        event({ order: 1, type: "insert" }),
        event({ order: 2, type: "update" }),
        event({ order: 3, type: "insert" }),
      ],
      { before },
    );
    expect(result.remove.map((row) => row.order)).toEqual([1, 2]);
    expect(result.reasons.superseded).toBe(2);
  });

  it("treats a latest delete as a tombstone anchor", () => {
    const result = planSquash(
      [event({ order: 1, type: "insert" }), event({ order: 2, type: "delete" })],
      {
        before,
      },
    );
    expect(result.remove.map((row) => row.order)).toEqual([1]);
    expect(result.reasons.deleted).toBe(1);
  });

  it("never removes update-only history without a full snapshot", () => {
    const result = planSquash(
      [event({ order: 1, type: "update" }), event({ order: 2, type: "update" })],
      {
        before,
      },
    );
    expect(result.remove).toEqual([]);
  });

  it("folds a partial update chain into its latest validated full snapshot", () => {
    const result = planSquash(
      [
        event({ order: 1, type: "insert" }),
        event({ order: 2, type: "update" }),
        event({ order: 3, type: "update", snapshot: true }),
      ],
      { before },
    );
    expect(result.remove.map((row) => row.order)).toEqual([1, 2]);
  });

  it("uses a full update snapshot as the base for a later partial update", () => {
    const result = planSquash(
      [
        event({ order: 1, type: "insert" }),
        event({ order: 2, type: "update", snapshot: true }),
        event({ order: 3, type: "update" }),
      ],
      { before },
    );
    expect(result.remove.map((row) => row.order)).toEqual([1]);
  });

  it("keeps recent history and never folds across a pinned latest event", () => {
    const recent = planSquash(
      [
        event({ order: 1, type: "insert" }),
        event({ order: 2, type: "update", at: before, snapshot: true }),
      ],
      { before },
    );
    expect(recent.remove.map((row) => row.order)).toEqual([1]);
    expect(recent.kept).toBe(1);

    const pinned = planSquash(
      [
        event({ order: 1, type: "insert" }),
        { ...event({ order: 2, type: "update", snapshot: true }), pinned: true },
      ],
      { before },
    );
    expect(pinned.remove).toEqual([]);
  });
});
