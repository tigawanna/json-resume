import {
  chatLabRun,
  isChatLabPreset,
  type ChatLabPresetId,
} from "@/routes/_dashboard/dev/chat-lab/-utils/chat-lab-script";
import { chatParamsFromRequestBody, toServerSentEventsResponse } from "@tanstack/ai";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { isAllowedOrigin, jsonError, preflightResponse, withCors } from "./-utils/same-origin-cors";

const forwardedSchema = z.object({
  labPreset: z.string().optional(),
  resumeId: z.string().optional(),
});

export const Route = createFileRoute("/api/ai/chat-lab")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        if (!import.meta.env.DEV) return jsonError({ request, message: "Not found", status: 404 });
        if (!isAllowedOrigin({ request }))
          return jsonError({
            request,
            message: "Chat lab is only available from this app.",
            status: 400,
          });

        try {
          const raw: unknown = await request.json();
          const params = await chatParamsFromRequestBody(raw);
          const data = forwardedSchema.parse(params.forwardedProps ?? {});
          const preset: ChatLabPresetId =
            data.labPreset && isChatLabPreset(data.labPreset) ? data.labPreset : "jd-draft";

          const stream = chatLabRun({
            preset,
            messages: params.messages,
            threadId: params.threadId,
            resumeId: data.resumeId,
            signal: request.signal,
          });

          return withCors({ response: toServerSentEventsResponse(stream), request });
        } catch (error: unknown) {
          let message = "Unable to process chat lab request";
          if (error instanceof z.ZodError) message = "Invalid chat lab payload";
          else if (error instanceof Error) message = error.message;
          return jsonError({ request, message, status: 400 });
        }
      },
      OPTIONS: async ({ request }: { request: Request }) => preflightResponse({ request }),
    },
  },
});
