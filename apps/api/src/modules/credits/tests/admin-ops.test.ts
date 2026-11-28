import { afterAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@api/db/client";
import { user } from "@repo/db/schema/auth-schema";
import { adminGrantCredits } from "@api/modules/credits";
import { cleanupTouchedUsers, signUp } from "./test-helpers";

afterAll(cleanupTouchedUsers);

describe("admin grants and adjustments", () => {
  it("rejects grants to unknown and banned users", async () => {
    const adminId = "any-admin-user-id";

    await expect(
      adminGrantCredits({ userId: "no-such-user", amount: 1, reason: "x", adminUserId: adminId }),
    ).rejects.toMatchObject({ code: "UNKNOWN_USER" });

    const { userId } = await signUp("grant-banned@example.com", "Banned");
    await db.update(user).set({ banned: true }).where(eq(user.id, userId));
    await expect(
      adminGrantCredits({ userId, amount: 1, reason: "x", adminUserId: adminId }),
    ).rejects.toMatchObject({ code: "USER_BANNED" });
  });
});
