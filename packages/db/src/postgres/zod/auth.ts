import { authClaimOutbox, authIdentity, userEntitlement } from "../schema/auth-access-schema.ts";
import { user } from "../schema/auth-schema.ts";
import { drizzleZod } from "./table.ts";

export const userZod = drizzleZod({ table: user });
export const authIdentityZod = drizzleZod({ table: authIdentity });
export const userEntitlementZod = drizzleZod({ table: userEntitlement });
export const authClaimOutboxZod = drizzleZod({ table: authClaimOutbox });
