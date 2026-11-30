import type { user } from "@repo/db/postgres/schema/auth-schema";

/** Signed-in caller attached to the request by AppAuthGuard. */
export type UserWithRole = typeof user.$inferSelect;

/** True when the comma-separated role string includes any required role. */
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
