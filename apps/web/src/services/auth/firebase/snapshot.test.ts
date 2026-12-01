import { FirebaseSession } from "@/lib/firebase/auth";
import { describe, expect, it } from "vite-plus/test";
import { defaultAuthClaims, signedOutSnapshot } from "../types";
import { firebaseLoadingSnapshot, firebaseSessionSnapshot } from "./snapshot";

const identity = {
  uid: "firebase-user-1",
  email: "person@example.com",
  displayName: "Person",
  photoURL: null,
  emailVerified: true,
  createdAt: "Wed, 01 Jan 2026 00:00:00 GMT",
};

describe("Firebase auth snapshots", () => {
  it("uses fail-closed claim defaults while loading and signed out", () => {
    expect(firebaseLoadingSnapshot().claims).toEqual(defaultAuthClaims);
    expect(signedOutSnapshot({ provider: "firebase" }).claims).toEqual(defaultAuthClaims);
  });

  it("parses premium, waitlist, credit availability, version, and role claims", () => {
    const session: FirebaseSession = {
      user: identity,
      claims: {
        entitlements: ["premium", 42],
        premium: { source: "waitlist", tier: "pro" },
        waitlist: true,
        creditsAvailable: true,
        claimVersion: 7,
        appRole: "admin",
      },
    };

    expect(firebaseSessionSnapshot({ session }).claims).toEqual({
      entitlements: ["premium"],
      premium: { source: "waitlist", tier: "pro" },
      waitlist: true,
      creditsAvailable: true,
      claimVersion: 7,
      appRole: "admin",
    });
  });

  it("normalizes malformed claims to safe defaults", () => {
    const session: FirebaseSession = {
      user: identity,
      claims: {
        entitlements: "premium",
        premium: { source: "guess", tier: 1 },
        waitlist: "true",
        creditsAvailable: 1,
        claimVersion: -1,
        appRole: "",
      },
    };

    expect(firebaseSessionSnapshot({ session }).claims).toEqual(defaultAuthClaims);
  });

  it.each([
    [
      { source: "purchase", tier: null },
      { source: "purchase", tier: null },
    ],
    [{ source: "admin" }, { source: "admin", tier: null }],
    [null, null],
  ])("normalizes premium metadata %j", (premium, expected) => {
    const session: FirebaseSession = { user: identity, claims: { premium } };
    expect(firebaseSessionSnapshot({ session }).claims.premium).toEqual(expected);
  });
});
