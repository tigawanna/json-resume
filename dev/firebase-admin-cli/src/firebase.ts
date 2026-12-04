import { cert, initializeApp } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import { fileURLToPath } from "node:url";


const SERVICE_ACCOUNT_PATH =
  process.env.FIREBASE_SERVICE_ACCOUNT_PATH ??
  fileURLToPath(new URL("../../../service-account.json", import.meta.url));

export function createAuth(): Auth {
  if (process.env.FIREBASE_AUTH_EMULATOR_HOST) {
    return getAuth(initializeApp({ projectId: process.env.FIREBASE_PROJECT_ID }));
  }

  return getAuth(initializeApp({ credential: cert(SERVICE_ACCOUNT_PATH) }));
}
