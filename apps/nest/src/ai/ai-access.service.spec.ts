import { ConfigService } from "@nestjs/config";
import { Test } from "@nestjs/testing";
import { describe, expect, it, vi } from "vitest";
import { EntitlementsService } from "../auth/entitlements/entitlements.service.js";
import { CreditsService } from "../credits/credits.service.js";
import { AiAccessService } from "./ai-access.service.js";

async function createAccessService({
  allowAnonymous = false,
  premium = true,
  available = 20,
}: {
  allowAnonymous?: boolean;
  premium?: boolean;
  available?: number;
} = {}) {
  const moduleRef = await Test.createTestingModule({
    providers: [
      AiAccessService,
      {
        provide: ConfigService,
        useValue: {
          get: (key: string) =>
            key === "HOSTED_AI_ALLOW_ANONYMOUS" && allowAnonymous ? "true" : undefined,
        },
      },
      { provide: EntitlementsService, useValue: { hasPremium: vi.fn(async () => premium) } },
      {
        provide: CreditsService,
        useValue: {
          check: vi.fn(async () => ({
            available,
            monthly: available,
            bonus: 0,
            resetsAt: "2026-12-01T00:00:00.000Z",
          })),
        },
      },
    ],
  }).compile();
  return moduleRef.get(AiAccessService);
}

const banned = { id: "user-2", banned: true };

describe("AI access", () => {
  it("allows local anonymous orchestration only when configured", async () => {
    const allowed = await createAccessService({ allowAnonymous: true });
    const denied = await createAccessService({ allowAnonymous: false });
    await expect(allowed.resolveAccess({})).resolves.toEqual({ ok: true, userId: "local" });
    await expect(denied.resolveAccess({})).resolves.toMatchObject({ ok: false, status: 401 });
  });

  it("never lets a banned account fall back to anonymous", async () => {
    const access = await createAccessService({ allowAnonymous: true });
    await expect(access.resolveAccess({ current: banned })).resolves.toMatchObject({
      ok: false,
      status: 401,
    });
  });

  it("rejects free users before checking the wallet", async () => {
    const access = await createAccessService({ premium: false });
    await expect(
      access.resolveAccess({ current: { id: "free", banned: false } }),
    ).resolves.toMatchObject({
      ok: false,
      status: 403,
    });
  });

  it("rejects premium users with no credits", async () => {
    const access = await createAccessService({ available: 0 });
    await expect(
      access.resolveAccess({ current: { id: "empty", banned: false } }),
    ).resolves.toMatchObject({
      ok: false,
      status: 402,
    });
  });

  it("allows premium users with credits", async () => {
    const access = await createAccessService();
    await expect(access.resolveAccess({ current: { id: "pro", banned: false } })).resolves.toEqual({
      ok: true,
      userId: "pro",
    });
  });
});
