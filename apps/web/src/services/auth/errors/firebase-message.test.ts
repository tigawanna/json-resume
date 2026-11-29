import { describe, expect, it } from "vite-plus/test";
import { authErrorMessage } from "./firebase-message";

describe("authErrorMessage", () => {
  it("maps a Firebase code to a user-facing message", () => {
    expect(
      authErrorMessage({
        code: "auth/email-already-in-use",
        message: "Firebase: Error (auth/email-already-in-use).",
        fallback: "Could not sign up",
      }),
    ).toBe("An account with this email already exists. Try signing in instead.");
  });

  it("uses the fallback for unrecognized Firebase errors", () => {
    expect(
      authErrorMessage({
        code: "auth/some-new-code",
        message: "Firebase: Error (auth/some-new-code).",
        fallback: "Could not sign up",
      }),
    ).toBe("Could not sign up");
  });

  it("keeps a non-Firebase message for application errors", () => {
    expect(
      authErrorMessage({ code: "AUTH_ERROR", message: "Invalid credentials", fallback: "Oops" }),
    ).toBe("Invalid credentials");
  });
});
