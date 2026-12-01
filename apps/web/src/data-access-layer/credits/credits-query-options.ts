import {
  creditsControllerCheck,
  creditsControllerLedger,
  creditsControllerRead,
} from "@/services/nest/client";
import type {
  CreditsResponseDto,
  CreditLedgerPageDto,
  WalletCheckResponseDto,
} from "@/services/nest/generated/models";
import { mutationOptions, queryOptions } from "@tanstack/react-query";
import type { queryKeyPrefixes } from "@/data-access-layer/query-keys";
import { canReadCredits } from "@/modules/credits/access";
import { authService } from "@/services/auth";
import { unavailableLedger, unavailableWallet } from "./credits-fallback";

type CreditsKey = (typeof queryKeyPrefixes)["credits"];
type WalletKey = (typeof queryKeyPrefixes)["wallet"];

export type CreditWalletResponse = CreditsResponseDto;
export type WalletCheckResponse = WalletCheckResponseDto;

export type CreditLedgerFilters = {
  page: number;
  perPage: number;
};

export type CreditLedgerResponse = CreditLedgerPageDto;

export {
  adminAdjustCreditsMutationOptions,
  adminGrantCreditsMutationOptions,
  adminUserCreditsQueryOptions,
  adminUserWalletQueryOptions,
} from "./admin-credits-query-options";
export type {
  AdminAdjustInput,
  AdminCreditLedgerResponse,
  AdminCreditMutationResponse,
  AdminGrantInput,
  AdminWalletResponse,
} from "./admin-credits-query-options";

/** The viewer's wallet. Reading it lazily allocates the current month. */
export function creditWalletQueryOptions(input: { userId: string | null; enabled: boolean }) {
  return queryOptions({
    queryKey: ["wallet", "viewer", input.userId] satisfies [WalletKey, "viewer", string | null],
    enabled: input.enabled && input.userId !== null,
    queryFn: async () => {
      if (!canReadCredits({ snapshot: authService.getSnapshot() })) return unavailableWallet();
      try {
        return await creditsControllerRead<true>();
      } catch {
        // The wallet is informational here. A bad origin or expired session
        // just means no credits until the next successful read.
        return unavailableWallet();
      }
    },
  });
}

export function walletCheckMutationOptions() {
  return mutationOptions({
    mutationKey: ["wallet", "check"],
    mutationFn: (input: { action: "create" | "clone" | "import" | "tailor" }) =>
      creditsControllerCheck<true>({ body: input }),
  });
}

export function creditLedgerQueryOptions(
  input: CreditLedgerFilters & { userId: string | null; enabled: boolean },
) {
  return queryOptions({
    queryKey: [
      "credits",
      "viewer",
      input.userId,
      { page: input.page, perPage: input.perPage },
    ] satisfies [CreditsKey, "viewer", string | null, ...unknown[]],
    enabled: input.enabled && input.userId !== null,
    queryFn: async () => {
      if (!canReadCredits({ snapshot: authService.getSnapshot() })) {
        return unavailableLedger({ page: input.page, perPage: input.perPage });
      }
      try {
        return await creditsControllerLedger<true>({
          query: { page: input.page, perPage: input.perPage },
        });
      } catch {
        return unavailableLedger({ page: input.page, perPage: input.perPage });
      }
    },
  });
}
