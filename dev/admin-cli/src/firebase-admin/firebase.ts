import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { cert, initializeApp } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";

function serviceAccountPath(): string {
  if (process.env.FIREBASE_SERVICE_ACCOUNT_PATH) return process.env.FIREBASE_SERVICE_ACCOUNT_PATH;
  const candidates = [
    fileURLToPath(new URL("../../service-account.json", import.meta.url)),
    fileURLToPath(new URL("../../../service-account.json", import.meta.url)),
    fileURLToPath(new URL("../../../../service-account.json", import.meta.url)),
  ];
  const found = candidates.find((path) => existsSync(path));
  if (!found) {
    throw new Error(
      "No service-account.json found. Set FIREBASE_SERVICE_ACCOUNT_PATH or place the file in this package.",
    );
  }
  return found;
}

export function createAuth(): Auth {
  if (process.env.FIREBASE_AUTH_EMULATOR_HOST) {
    return getAuth(initializeApp({ projectId: process.env.FIREBASE_PROJECT_ID }));
  }
  return getAuth(initializeApp({ credential: cert(serviceAccountPath()) }));
}
