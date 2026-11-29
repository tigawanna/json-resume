/**
 * Firebase error codes are stable; their `message` strings are SDK internals
 * ("Firebase: Error (auth/...).") and must not be shown to users.
 */
const firebaseMessages: Record<string, string> = {
  "auth/account-exists-with-different-credential":
    "An account already exists with a different sign-in method. Try that method instead.",
  "auth/cancelled-popup-request": "Sign-in was cancelled. Try again.",
  "auth/credential-already-in-use": "This account is already linked to another sign-in method.",
  "auth/email-already-in-use": "An account with this email already exists. Try signing in instead.",
  "auth/expired-action-code": "This link has expired. Request a new one.",
  "auth/internal-error": "Something went wrong on our end. Please try again.",
  "auth/invalid-action-code": "This link is invalid or has already been used. Request a new one.",
  "auth/invalid-credential": "The email or password is incorrect.",
  "auth/invalid-email": "Enter a valid email address.",
  "auth/network-request-failed": "Check your connection and try again.",
  "auth/operation-not-allowed": "This sign-in method isn't available. Try another one.",
  "auth/popup-blocked": "Allow pop-ups for this site, then try again.",
  "auth/popup-closed-by-user": "Sign-in was cancelled. Try again.",
  "auth/quota-exceeded": "Too many requests right now. Try again later.",
  "auth/requires-recent-login": "Sign in again to continue.",
  "auth/too-many-requests": "Too many attempts. Wait a moment and try again.",
  "auth/user-disabled": "This account has been disabled. Contact support for help.",
  "auth/user-not-found": "The email or password is incorrect.",
  "auth/weak-password": "This password is too weak. Try a longer one.",
  "auth/wrong-password": "The email or password is incorrect.",
};

const firebaseMessagePattern = /^Firebase:|\(auth\/[^)]+\)/i;

export function authErrorMessage({
  code,
  message,
  fallback,
}: {
  code: string;
  message: string | undefined;
  fallback: string;
}): string {
  const mapped = firebaseMessages[code];
  if (mapped) return mapped;
  if (message && !firebaseMessagePattern.test(message)) return message;
  return fallback;
}
