import type { user } from "@repo/db/postgres/schema/auth-schema";
import type { Auth } from "../better-auth/create-auth.js";

/** Provider-neutral signed-in caller attached to the request by AppAuthGuard. */
export type UserWithRole = typeof user.$inferSelect;

/** Full Better Auth session payload attached by AppAuthGuard. */
export type AuthSession = NonNullable<Awaited<ReturnType<Auth["api"]["getSession"]>>>;

/** True when the comma-separated Better Auth role string includes any required role. */
export function hasRole({
  role,
  required,
}: {
  role: string | null | undefined;
  required: string[];
}) {
  const held = (role ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter((value) => value.length > 0);
  return required.some((value) => held.includes(value));
}
