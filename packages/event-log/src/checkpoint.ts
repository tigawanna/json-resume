import type { SquashableEvent } from "@repo/isomorphic/sync/squash-plan";

/**
 * Advance only across expired, unpinned events. If a suffix starts with a
 * partial update and contains no full anchor, stop before it so the next pass
 * can load the base row. Pinned events also form a barrier so projection
 * markers are not skipped.
 */
function rowId(event: SquashableEvent) {
  return `${event.collectionId}\u0000${event.key}`;
}

function unanchoredRows(events: SquashableEvent[]) {
  const firstByRow = new Map<string, SquashableEvent>();
  const anchoredRows = new Set<string>();
  for (const event of events) {
    const key = rowId(event);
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

export function unanchoredRowKeys(events: SquashableEvent[]) {
  return unanchoredRows(events).map(([, first]) => ({
    collectionId: first.collectionId,
    key: first.key,
    firstOrder: first.order,
  }));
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
    if (event.at >= before) continue;
    if (event.pinned) {
      barrier = Math.min(barrier, event.order - 1);
      continue;
    }
    through = Math.max(through, event.order);
  }
  for (const [, first] of unanchoredRows(events)) barrier = Math.min(barrier, first.order - 1);
  return Math.min(through, barrier);
}
