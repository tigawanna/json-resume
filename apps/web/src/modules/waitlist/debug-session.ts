import type { AuthSnapshot } from "@/services/auth/types";

/** Dev-only Firebase identity + custom claims for waitlist activation debugging. */
export function logWaitlistAuthSession({
  label,
  snapshot,
}: {
  label: string;
  snapshot: AuthSnapshot;
}) {
  if (!import.meta.env.DEV) return;
  console.info(`[waitlist] ${label}`, {
    status: snapshot.status,
    user: snapshot.user,
    claims: snapshot.claims,
  });
}
