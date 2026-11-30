import { reportRenderError } from "@/modules/analytics/error-signals";
import { RouterErrorComponent } from "@/lib/tanstack/router/RouterErrorComponent";
import * as Sentry from "@sentry/tanstackstart-react";
import { useEffect } from "react";

function ErrorFallback({ error, resetError }: { error: unknown; resetError: () => void }) {
  useEffect(() => {
    reportRenderError({ error });
  }, [error]);

  return <RouterErrorComponent error={error} resetError={resetError} />;
}

export function SentryErrorBoundary({ children }: { children: React.ReactNode }) {
  return (
    <Sentry.ErrorBoundary
      fallback={(fallbackProps) => (
        <ErrorFallback
          error={fallbackProps.error}
          resetError={() => {
            fallbackProps.resetError();
          }}
        />
      )}
    >
      {children}
    </Sentry.ErrorBoundary>
  );
}

export function SentryRouterErrorComponent({
  error,
  reset,
}: {
  error: unknown;
  reset?: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
    reportRenderError({ error });
  }, [error]);

  return (
    <RouterErrorComponent
      error={error}
      resetError={
        reset
          ? () => {
              reset();
            }
          : undefined
      }
    />
  );
}
