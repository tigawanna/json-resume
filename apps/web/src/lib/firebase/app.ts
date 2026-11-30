import { type FirebaseApp, getApps, initializeApp } from "@firebase/app";
import type { FirebaseConfig } from "./config";

/** The one named app used by both Firebase Auth and Firebase Analytics. */
export function getFirebaseApp({ config }: { config: FirebaseConfig }): FirebaseApp {
  const existing = getApps().find((app) => app.name === config.projectId);
  return existing ?? initializeApp(config, config.projectId);
}
