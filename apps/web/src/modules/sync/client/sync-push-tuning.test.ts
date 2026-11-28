/* Tests HTTP-413 push backoff: batch-size steps and byte caps. */
import { describe, expect, it } from "vite-plus/test";
import { limitsAfterTooLarge } from "./sync-push-tuning";

describe("sync push tuning", () => {
  it("drops the batch size a rung and caps bytes under the rejected request", () => {
    const next = limitsAfterTooLarge(
      { pushBatchSize: 50, maxPushBytes: 3_500_000 },
      undefined,
      { events: 50, bytes: 3_000_000, status: "too-large" },
      1_000,
    );
    expect(next?.limits).toEqual({ pushBatchSize: 40, maxPushBytes: 2_400_000 });
    expect(next?.stats.lastTooLarge).toMatchObject({ droppedFrom: 50, droppedTo: 40 });
  });

  it("follows the library's 413 halving down instead of only one rung", () => {
    const next = limitsAfterTooLarge(
      { pushBatchSize: 40, maxPushBytes: null },
      undefined,
      { events: 13, bytes: 2_000_000, status: "too-large" },
      0,
    );
    expect(next?.limits.pushBatchSize).toBe(10);
  });

  it("does not lower limits for a single oversized event", () => {
    expect(
      limitsAfterTooLarge(
        { pushBatchSize: 10, maxPushBytes: 3_500_000 },
        undefined,
        { events: 1, bytes: 9_000_000, status: "too-large" },
        0,
      ),
    ).toBeNull();
  });
});
