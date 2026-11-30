import type { AnalyticsGateway } from "@/lib/firebase/analytics";

export const appErrorTypes = ["uncaught_error", "promise_rejection", "render_error"] as const;
export type AppErrorType = (typeof appErrorTypes)[number];

export type ErrorSignal = {
  screenName: string;
  errorType: AppErrorType;
  message: string;
};

const MAX_LENGTH = 100;

/**
 * Build a low-cardinality, PII-free error signal. Returns null when there is no
 * safe message to send (for example a failed image load with no error text).
 */
export function buildErrorSignal({
  screenName,
  errorType,
  reason,
}: {
  screenName: string;
  errorType: AppErrorType;
  reason: unknown;
}): ErrorSignal | null {
  const message = readMessage({ reason });
  if (!message) return null;
  return {
    screenName: screenName.slice(0, MAX_LENGTH),
    errorType,
    message: sanitizeMessage({ message }),
  };
}

function readMessage({ reason }: { reason: unknown }): string {
  if (reason instanceof Error) return reason.message;
  if (typeof reason === "string") return reason;
  if (typeof reason === "number" || typeof reason === "boolean") return String(reason);
  if (typeof reason === "object" && reason !== null && "message" in reason) {
    const message = reason.message;
    if (typeof message === "string") return message;
  }
  return "Non-Error rejection";
}

function sanitizeMessage({ message }: { message: string }): string {
  return message
    .replace(/https?:\/\/\S+/gi, "URL")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "EMAIL")
    .replace(/\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/gi, "ID")
    .replace(/\b[A-Za-z0-9_-]{20,}\b/g, "ID")
    .replace(/\b\d{4,}\b/g, "#")
    .replace(/[?&][^\s=&]+=[^\s&]*/g, "?REDACTED")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_LENGTH);
}

type RenderErrorReporter = (input: { error: unknown }) => void;
let renderErrorReporter: RenderErrorReporter | null = null;

/** Bridge from the React/Sentry error boundary to analytics. */
export function reportRenderError(input: { error: unknown }): void {
  renderErrorReporter?.(input);
}

/**
 * Attach global error listeners plus the render-error bridge. The reporter is
 * only installed here, so errors stay out of GA4 while analytics is disabled.
 */
export function registerErrorSignals({
  analytics,
  getScreenName,
}: {
  analytics: AnalyticsGateway;
  getScreenName: () => string;
}): () => void {
  const log = (errorType: AppErrorType, reason: unknown) => {
    const signal = buildErrorSignal({ screenName: getScreenName(), errorType, reason });
    if (signal) analytics.logError(signal);
  };

  const onError = (event: ErrorEvent) => {
    // Resource-load failures have no message; do not count them as JS errors.
    if (!event.message) return;
    log("uncaught_error", event.error ?? event.message);
  };
  const onRejection = (event: PromiseRejectionEvent) => {
    log("promise_rejection", event.reason);
  };
  const reporter: RenderErrorReporter = ({ error }) => log("render_error", error);

  const target = typeof window === "undefined" ? null : window;
  target?.addEventListener("error", onError);
  target?.addEventListener("unhandledrejection", onRejection);
  renderErrorReporter = reporter;

  return () => {
    target?.removeEventListener("error", onError);
    target?.removeEventListener("unhandledrejection", onRejection);
    if (renderErrorReporter === reporter) renderErrorReporter = null;
  };
}
