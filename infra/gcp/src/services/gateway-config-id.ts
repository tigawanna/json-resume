import { createHash } from "node:crypto";
import { GATEWAY_CONFIG_ID } from "./gateway-names.ts";

/** OpenAPI is immutable on a config id. Hash so a spec change creates, not delete-in-place. */
export function gatewayConfigIdFor({ contents }: { contents: string }) {
  const digest = createHash("sha256").update(contents).digest("hex").slice(0, 8);
  return `${GATEWAY_CONFIG_ID}-${digest}`;
}
