import { setTimeout as delay } from "node:timers/promises";

export const SHUTDOWN_DRAIN_MS = 500;

/** Let the load balancer observe 503s before Nest stops accepting and drains requests. */
export async function drainAndClose({
  markShuttingDown,
  close,
  drainMs = SHUTDOWN_DRAIN_MS,
}: {
  markShuttingDown: () => void;
  close: () => Promise<void>;
  drainMs?: number;
}) {
  markShuttingDown();
  await delay(drainMs);
  await close();
}
