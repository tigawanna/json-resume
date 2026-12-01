/**
 * Browser collection events carry complete rows. Legacy/custom writers can send
 * partial updates, which do not have the row identity and timestamps. Only the
 * former are safe to use as a standalone replay snapshot.
 */
export function isFullSnapshot({
  key,
  type,
  payload,
}: {
  key: string;
  type: "insert" | "update" | "delete";
  payload: Record<string, unknown>;
}) {
  return (
    type !== "delete" &&
    payload.id === key &&
    typeof payload.createdAt === "number" &&
    typeof payload.updatedAt === "number"
  );
}
