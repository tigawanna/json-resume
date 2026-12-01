import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({ creditsAvailable: true }));

vi.mock("@/services/auth", () => ({
  authService: {
    getSnapshot: () => ({
      status: "authenticated",
      user: { id: "user-1", emailVerified: true },
      claims: {
        creditsAvailable: mocks.creditsAvailable,
        entitlements: mocks.creditsAvailable ? ["premium"] : [],
      },
    }),
  },
}));

vi.mock("@/services/nest/client", () => ({
  creditsControllerRead: vi.fn(),
  creditsControllerLedger: vi.fn(),
  creditsControllerCheck: vi.fn(),
  adminCreditsControllerRead: vi.fn(),
  adminCreditsControllerLedger: vi.fn(),
  adminCreditsControllerGrant: vi.fn(),
  adminCreditsControllerAdjust: vi.fn(),
}));

import { creditsControllerLedger, creditsControllerRead } from "@/services/nest/client";
import {
  adminUserCreditsQueryOptions,
  adminUserWalletQueryOptions,
  creditLedgerQueryOptions,
  creditWalletQueryOptions,
} from "./credits-query-options";

function queryClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

describe("viewer credits query options", () => {
  beforeEach(() => {
    mocks.creditsAvailable = true;
    vi.mocked(creditsControllerRead).mockReset();
    vi.mocked(creditsControllerLedger).mockReset();
  });

  it("scopes wallet keys by Firebase user id and disables non-premium reads", () => {
    const disabled = creditWalletQueryOptions({ userId: "user-1", enabled: false });
    const enabled = creditWalletQueryOptions({ userId: "user-1", enabled: true });
    const otherUser = creditWalletQueryOptions({ userId: "user-2", enabled: true });

    expect(disabled.queryKey).toEqual(["wallet", "viewer", "user-1"]);
    expect(disabled.enabled).toBe(false);
    expect(enabled.enabled).toBe(true);
    expect(otherUser.queryKey).not.toEqual(enabled.queryKey);
  });

  it("cannot enable a wallet or ledger query without a user id", () => {
    expect(creditWalletQueryOptions({ userId: null, enabled: true }).enabled).toBe(false);
    expect(
      creditLedgerQueryOptions({ userId: null, enabled: true, page: 1, perPage: 20 }).enabled,
    ).toBe(false);
  });

  it("scopes ledger filters by user and preserves the disabled flag", () => {
    const options = creditLedgerQueryOptions({
      userId: "user-1",
      enabled: false,
      page: 2,
      perPage: 20,
    });

    expect(options.queryKey).toEqual(["credits", "viewer", "user-1", { page: 2, perPage: 20 }]);
    expect(options.enabled).toBe(false);
  });

  it("leaves admin wallet and ledger keys unchanged", () => {
    expect(adminUserWalletQueryOptions({ userId: "user-1" }).queryKey).toEqual([
      "wallet",
      "admin",
      "user-1",
    ]);
    expect(
      adminUserCreditsQueryOptions({ userId: "user-1", page: 1, perPage: 20 }).queryKey,
    ).toEqual(["credits", "admin", { userId: "user-1", page: 1, perPage: 20 }]);
  });

  it("does not ping /credits without the credits claim", async () => {
    mocks.creditsAvailable = false;

    const wallet = await queryClient().fetchQuery(
      creditWalletQueryOptions({ userId: "user-1", enabled: true }),
    );

    expect(wallet.available).toBe(0);
    expect(creditsControllerRead).not.toHaveBeenCalled();
  });

  it("swallows a Nest wallet failure as zero credits", async () => {
    vi.mocked(creditsControllerRead).mockRejectedValueOnce(new TypeError("Failed to fetch"));

    const wallet = await queryClient().fetchQuery(
      creditWalletQueryOptions({ userId: "user-1", enabled: true }),
    );

    expect(wallet.available).toBe(0);
    expect(wallet.monthly).toBe(0);
  });

  it("does not ping the ledger without the credits claim", async () => {
    mocks.creditsAvailable = false;

    const ledger = await queryClient().fetchQuery(
      creditLedgerQueryOptions({ userId: "user-1", enabled: true, page: 1, perPage: 20 }),
    );

    expect(ledger.items).toEqual([]);
    expect(creditsControllerLedger).not.toHaveBeenCalled();
  });
});
