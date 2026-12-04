import {
  attachedConfigId,
  describeGateway,
  gatewayLocation,
  gcloud,
  waitUntilGatewayIdle,
} from "./gcloud.ts";
import { GATEWAY_API_ID, GATEWAY_ID } from "./names.ts";

/**
 * Gateway + SSE (`--enable-streaming` is create-only). Do not create when
 * describe already sees the name (CREATING). Update only when ACTIVE and
 * the attached config id differs.
 */
export async function ensureStreamingGateway({ apiConfigId }: { apiConfigId: string }) {
  const state = await waitUntilGatewayIdle();
  if (state === "") {
    await gcloud([
      "api-gateway",
      "gateways",
      "create",
      GATEWAY_ID,
      `--api=${GATEWAY_API_ID}`,
      `--api-config=${apiConfigId}`,
      "--display-name=CraVfted Gateway",
      "--enable-streaming",
      ...gatewayLocation,
    ]);
    await waitUntilGatewayIdle();
  } else if (state === "ACTIVE" && (await attachedConfigId()) !== apiConfigId) {
    try {
      await gcloud([
        "api-gateway",
        "gateways",
        "update",
        GATEWAY_ID,
        `--api-config=${apiConfigId}`,
        `--api=${GATEWAY_API_ID}`,
        ...gatewayLocation,
      ]);
    } catch (error: unknown) {
      const text = error instanceof Error ? error.message : String(error);
      if (!text.includes("ABORTED") && !text.includes("being created")) throw error;
      await waitUntilGatewayIdle();
    }
  }
  return `https://${await describeGateway({ field: "defaultHostname" })}`;
}
