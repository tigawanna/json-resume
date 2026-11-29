import type { SquashableEvent } from "@repo/isomorphic/sync/squash-plan";

/**
 * Advance only across expired events. If a suffix starts with a partial update
 * and contains no full anchor, stop before it so the next pass loads the base.
 */
function unanchoredRows(events: SquashableEvent[]) {
  const firstByRow = new Map<string, SquashableEvent>();
  const anchoredRows = new Set<string>();
  for (const event of events) {
    const key = `${event.collectionId}\u0000${event.key}`;
    if (!firstByRow.has(key)) firstByRow.set(key, event);
    if (event.type !== "update" || event.snapshot) anchoredRows.add(key);
  }
  return [...firstByRow].filter(
    ([key, first]) => first.type === "update" && !first.snapshot && !anchoredRows.has(key),
  );
}

export function hasUnanchoredPartial(events: SquashableEvent[]) {
  return unanchoredRows(events).length > 0;
}

export function safeCheckpoint({
  events,
  before,
  current,
}: {
  events: SquashableEvent[];
  before: number;
  current: number;
}) {
  let through = current;
  let barrier = Number.POSITIVE_INFINITY;
  for (const event of events) {
    if (event.at < before) through = Math.max(through, event.order);
  }
  for (const [, first] of unanchoredRows(events)) barrier = Math.min(barrier, first.order - 1);
  return Math.min(through, barrier);
}
