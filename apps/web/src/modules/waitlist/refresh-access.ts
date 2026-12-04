import { authService } from "@/services/auth";
import { logWaitlistAuthSession } from "./debug-session";

const RETRY_DELAYS_MS = [0, 300, 700, 1200, 2000];

function waitlistAccessReady({
  snapshot,
}: {
  snapshot: ReturnType<typeof authService.getSnapshot>;
}) {
  return snapshot.claims.waitlist === true || snapshot.claims.premium !== null;
}

/** Force-refresh the ID token until waitlist/premium claims appear. */
export async function refreshWaitlistAccess() {
  for (const [attempt, delayMs] of RETRY_DELAYS_MS.entries()) {
    if (delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
    await authService.refreshClaims();
    const snapshot = authService.getSnapshot();
    logWaitlistAuthSession({
      label: `token refresh attempt ${attempt + 1}`,
      snapshot,
    });
    if (waitlistAccessReady({ snapshot })) return;
  }
}
