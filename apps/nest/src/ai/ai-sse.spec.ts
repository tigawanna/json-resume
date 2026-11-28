import { once } from "node:events";
import { createServer } from "node:http";
import { EventType, type StreamChunk } from "@tanstack/ai";
import { describe, expect, it } from "vitest";
import { sendAiSse } from "./ai-sse.js";

const frontendOrigin = "http://localhost:3040";

async function startSseServer({
  stream,
  abortController,
}: {
  stream: AsyncIterable<StreamChunk>;
  abortController: AbortController;
}) {
  const server = createServer(async (_request, response) => {
    await sendAiSse({ response, stream, frontendOrigin, abortController });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing test server address");
  return {
    url: `http://127.0.0.1:${address.port}`,
    async close() {
      server.closeAllConnections();
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    },
  };
}

describe("AI SSE transport", () => {
  it("aborts the shared model controller when the client disconnects", async () => {
    const abortController = new AbortController();
    async function* pendingStream(): AsyncGenerator<StreamChunk> {
      yield { type: EventType.RUN_STARTED, threadId: "thread-1", runId: "run-1" };
      await new Promise<void>((resolve) => {
        abortController.signal.addEventListener("abort", () => resolve(), { once: true });
      });
    }
    const server = await startSseServer({ stream: pendingStream(), abortController });
    try {
      const response = await fetch(server.url);
      const reader = response.body?.getReader();
      if (!reader) throw new Error("Missing SSE response body");
      await reader.read();
      const aborted = once(abortController.signal, "abort");
      await reader.cancel();
      await aborted;
      expect(abortController.signal.aborted).toBe(true);
    } finally {
      await server.close();
    }
  });
});
