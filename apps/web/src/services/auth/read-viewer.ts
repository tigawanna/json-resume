import { NEST_API_ORIGIN } from "@/lib/env/client-env";
import { client } from "@/services/nest/generated/.kubb/client";
import { viewerControllerViewer } from "@/services/nest/generated/clients/auth/viewerControllerViewer";
import { AuthError, type AuthService, type AuthViewerUser } from "./types";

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
  if (snapshot.error) {
    throw new AuthError({
      code: "VIEWER_SESSION_UNAVAILABLE",
      message: "Your Firebase session could not be loaded",
      cause: snapshot.error,
    });
  }
  if (!snapshot.user) return null;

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
  } catch (error: unknown) {
    // Nest owns application identity (id, role, ban state). An unreachable API
    // leaves no viewer we can trust. Throw a typed error so the data-access
    // layer can surface a toast while keeping the viewer query non-fatal.
    throw new AuthError({
      code: "VIEWER_UNAVAILABLE",
      message: "Account services are currently unavailable",
      cause: error,
    });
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
