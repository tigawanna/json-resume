/** Local device-queue retention. Server compaction uses @repo/event-log (7 days). */
export const DEFAULT_CLIENT_RETENTION_MS = 24 * 60 * 60 * 1000;
export const DEFAULT_RETENTION_MS = DEFAULT_CLIENT_RETENTION_MS;

export type MutationType = "insert" | "update" | "delete";

/** The parts of an event the squash rule looks at, from the server log or a device queue. */
export type SquashableEvent = {
  collectionId: string;
  key: string;
  type: MutationType;
  /** Position in the log; higher is later. */
  order: number;
  /** Milliseconds since epoch, compared against the retention cutoff. */
  at: number;
  /** Counts as the row's latest event but is never removed. */
  pinned?: boolean;
  /** A validated full after-state that can replay on a fresh device by itself. */
  snapshot?: boolean;
};

export type SquashReason = "superseded" | "deleted";

export type SquashPlan<T extends SquashableEvent> = {
  remove: T[];
  kept: number;
  reasons: Record<SquashReason, number>;
};

const rowKey = (event: SquashableEvent) => `${event.collectionId}\u0000${event.key}`;

/**
 * Inserts are full snapshots and deletes are tombstones. A validated full update
 * snapshot can also replace its row history. Otherwise keep the newest
 * insert/delete and every later partial update so replay always has a complete
 * base row. Only events older than the retention cutoff can be removed.
 */
export function planSquash<T extends SquashableEvent>(
  events: readonly T[],
  options: { before: number },
): SquashPlan<T> {
  const latest = new Map<string, T>();
  const anchor = new Map<string, T>();
  for (const event of events) {
    const key = rowKey(event);
    const current = latest.get(key);
    if (!current || event.order > current.order) latest.set(key, event);
    const currentAnchor = anchor.get(key);
    if (
      (event.type !== "update" || event.snapshot) &&
      (!currentAnchor || event.order > currentAnchor.order)
    )
      anchor.set(key, event);
  }

  const remove: T[] = [];
  const reasons: Record<SquashReason, number> = { superseded: 0, deleted: 0 };
  for (const event of events) {
    const last = latest.get(rowKey(event));
    if (!last || last.pinned || event.pinned || event.at >= options.before) continue;
    if (last.type !== "update" || last.snapshot) {
      if (event.order === last.order) continue;
      remove.push(event);
      reasons[last.type === "delete" ? "deleted" : "superseded"] += 1;
      continue;
    }
    const base = anchor.get(rowKey(event));
    if (!base || event.order >= base.order) continue;
    remove.push(event);
    reasons.superseded += 1;
  }
  return { remove, kept: events.length - remove.length, reasons };
}

export type RestorableEvent = SquashableEvent & {
  id: string;
  payload: Record<string, unknown>;
  previous: Record<string, unknown> | null;
};

export type RestoreStep =
  | { kind: "upsert"; collectionId: string; key: string; row: Record<string, unknown> }
  | { kind: "remove"; collectionId: string; key: string };

export type RestorePlan = {
  steps: RestoreStep[];
  /** Rows changed after the target whose earlier state is no longer recorded. */
  unknown: { collectionId: string; key: string }[];
};

/**
 * Puts every row touched after `targetId` back to its state as of that event.
 * The state comes from the row's last event at or before the target, or failing
 * that from `previous` on its first event after it.
 */
export function planRestore(events: readonly RestorableEvent[], targetId: string): RestorePlan {
  const target = events.find((event) => event.id === targetId);
  if (!target) return { steps: [], unknown: [] };

  const ordered = [...events].sort((a, b) => a.order - b.order);
  const lastBefore = new Map<string, RestorableEvent>();
  const firstAfter = new Map<string, RestorableEvent>();
  for (const event of ordered) {
    const key = rowKey(event);
    if (event.order <= target.order) lastBefore.set(key, event);
    else if (!firstAfter.has(key)) firstAfter.set(key, event);
  }

  const steps: RestoreStep[] = [];
  const unknown: RestorePlan["unknown"] = [];
  for (const [key, after] of firstAfter) {
    const row = { collectionId: after.collectionId, key: after.key };
    const before = lastBefore.get(key);
    if (before) {
      steps.push(
        before.type === "delete"
          ? { kind: "remove", ...row }
          : { kind: "upsert", ...row, row: before.payload },
      );
    } else if (after.type === "insert") {
      steps.push({ kind: "remove", ...row });
    } else if (after.previous) {
      steps.push({ kind: "upsert", ...row, row: after.previous });
    } else {
      unknown.push(row);
    }
  }
  return { steps, unknown };
}
