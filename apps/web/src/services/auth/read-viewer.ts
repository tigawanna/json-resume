import type { AuthService, AuthSnapshot, AuthViewerUser } from "./types";

function waitForSession({ observe }: { observe: AuthService["observe"] }) {
  return new Promise<AuthSnapshot>((resolve) => {
    const unsubscribe = observe({
      onChange(snapshot) {
        if (snapshot.status === "loading") return;
        unsubscribe();
        resolve(snapshot);
      },
    });
  });
}

export async function readAuthViewer({
  observe,
}: {
  observe: AuthService["observe"];
}): Promise<AuthViewerUser | null> {
  if (typeof window === "undefined") return null;
  const snapshot = await waitForSession({ observe });
  if (snapshot.error) throw snapshot.error;
  const user = snapshot.user;
  if (!user) return null;
  return {
    id: user.id,
    name: user.name ?? "",
    email: user.email ?? "",
    emailVerified: user.emailVerified,
    image: user.image,
    role: snapshot.claims.appRole,
    banned: null,
    banReason: null,
    banExpires: null,
    createdAt: "",
    updatedAt: "",
  };
}
