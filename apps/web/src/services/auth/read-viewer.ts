import { NEST_API_ORIGIN } from "@/lib/env/client-env";
import { client } from "@/services/nest/generated/.kubb/client";
import { viewerControllerViewer } from "@/services/nest/generated/clients/auth/viewerControllerViewer";
import type { AuthService, AuthViewerUser } from "./types";

client.setConfig({ baseURL: `${NEST_API_ORIGIN}/api`, credentials: "omit" });

/**
 * Read the Postgres-backed viewer through Nest. Firebase claims populate the
 * client snapshot, but the application user ID, role, and ban state come from
 * Nest so Firebase UIDs never become application identities in the UI.
 */
export async function readAuthViewer({
  getIdToken,
  observe,
}: {
  getIdToken: AuthService["getIdToken"];
  observe: AuthService["observe"];
}): Promise<AuthViewerUser | null> {
  if (typeof window === "undefined") return null;
  const snapshot = await waitForSession({ observe });
  // Without a healthy Firebase session there is no identity for Nest to
  // resolve, so there is no application viewer to return.
  if (snapshot.error || !snapshot.user) return null;

  try {
    const { user } = await viewerControllerViewer({
      auth: async () => {
        const token = await getIdToken();
        if (!token) throw new Error("Firebase session has no ID token");
        return token;
      },
    });
    return {
      id: user.id,
      name: user.name ?? "",
      email: user.email ?? "",
      emailVerified: user.emailVerified,
      image: user.image ?? null,
      role: user.role ?? null,
      banned: user.banned,
      banReason: user.banReason,
      banExpires: user.banExpires,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  } catch {
    // Nest owns application identity (id, role, ban state). An unreachable API,
    // a rejected token, or an invalid response leaves no viewer we can trust.
    // Resolve as signed out instead of throwing: the viewer query feeds the
    // root beforeLoad and every suspense route, so one network error there
    // would otherwise crash the entire app.
    return null;
  }
}

function waitForSession({ observe }: { observe: AuthService["observe"] }) {
  return new Promise<Awaited<ReturnType<AuthService["getSnapshot"]>>>((resolve) => {
    const unsubscribe = observe({
      onChange(snapshot) {
        if (snapshot.status === "loading") return;
        unsubscribe();
        resolve(snapshot);
      },
    });
  });
}
