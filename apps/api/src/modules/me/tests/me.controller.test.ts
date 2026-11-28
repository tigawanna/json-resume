import { user } from "@repo/db/schema/auth-schema";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { apiClient, authSignUpRequest, sessionInit } from "@api/core/testing/api-client";
import { db } from "@api/db/client";

const createdEmails: string[] = [];

afterAll(async () => {
  for (const email of createdEmails) {
    await db.delete(user).where(eq(user.email, email));
  }
});

describe("MeController", () => {
  it("renames the authenticated user", async () => {
    const email = `test+rename-${Date.now()}@example.com`;
    createdEmails.push(email);

    const signup = await authSignUpRequest({ email, name: "Test User" });
    expect(signup.status).toBe(200);
    const setCookie = signup.headers.get("set-cookie");
    expect(setCookie).toBeTruthy();
    const cookie = setCookie!.split(";")[0]!;

    const update = await apiClient.api.me.$patch(
      { json: { name: "Renamed" } },
      sessionInit({ cookie }),
    );
    expect(update.status).toBe(200);
    if (!update.ok) throw new Error("expected a successful name update");
    const body = await update.json();
    expect(body.user.name).toBe("Renamed");
  });
});
