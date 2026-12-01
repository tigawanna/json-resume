import type { AuthService, AuthUser } from "./types";

/** Wait until Firebase reports a session, then return that user. */
export async function waitForAuthUser({
  observe,
}: {
  observe: AuthService["observe"];
}): Promise<AuthUser | null> {
  if (typeof window === "undefined") return null;
  return new Promise((resolve) => {
    const unsubscribe = observe({
      onChange(snapshot) {
        if (snapshot.status === "loading") return;
        unsubscribe();
        resolve(snapshot.user);
      },
    });
  });
}
