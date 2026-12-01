import type { AuthService, AuthUser } from "./types";

/** Wait until Firebase reports a session, then return that user. */
export async function waitForAuthUser({
  observe,
}: {
  observe: AuthService["observe"];
}): Promise<AuthUser | null> {
  if (typeof window === "undefined") return null;
  return new Promise((resolve) => {
    let settled = false;
    let unsubscribe: (() => void) | undefined;
    unsubscribe = observe({
      onChange(snapshot) {
        if (snapshot.status === "loading" || settled) return;
        settled = true;
        resolve(snapshot.user);
        // Firebase / the adapter may emit before observe() returns.
        queueMicrotask(() => unsubscribe?.());
      },
    });
  });
}
