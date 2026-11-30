import { viewerqueryOptions, type TViewer } from "@/data-access-layer/auth/viewer";
import { HeadContent, Scripts, createRootRouteWithContext } from "@tanstack/react-router";
import { createMiddleware } from "@tanstack/react-start";
import { evlogErrorHandler } from "evlog/nitro/v3";

import appCss from "../styles.css?url";

import { AnalyticsConsentBanner } from "@/components/consent/AnalyticsConsentBanner";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SentryErrorBoundary, SentryRouterErrorComponent } from "@/lib/sentry/error-boundary";
import { TanstackDevtools } from "@/lib/tanstack/devtools/devtools";
import { ThemeProvider } from "@/lib/tanstack/router/theme-provider";
import { AppConfig } from "@/utils/system";
import type { QueryClient } from "@tanstack/react-query";
import { z } from "zod";
interface MyRouterContext {
  queryClient: QueryClient;
  viewer?: TViewer;
  testValue?: string;
}

const searchparams = z.object({
  globalPage: z.number().optional(),
  globalSearch: z.string().optional(),
});

export const Route = createRootRouteWithContext<MyRouterContext>()({
  // Needed so the prerenderer can render a shell for the opted-in static pages.
  // All other routes inherit `defaultSsr: false` and stay client-only.
  ssr: true,
  server: {
    middleware: [createMiddleware().server(evlogErrorHandler)],
  },
  beforeLoad: async ({ context }) => {
    const viewer = await context.queryClient.query(viewerqueryOptions);
    return { viewer: viewer.data };
  },
  head: () => ({
    meta: [
      {
        title: AppConfig.name,
      },
      {
        charSet: "utf-8",
      },
      {
        name: "viewport",
        content: "width=device-width, initial-scale=1",
      },
      {
        title: AppConfig.name,
        description: AppConfig.description,
        keywords:
          "free resume builder for developers, ATS friendly PDF, JSON resume, software engineer resume, tailored resume",
        og: {
          title: AppConfig.name,
          description: AppConfig.description,
          image: "/og.png",
          type: "website",
        },
        twitter: {
          card: "summary_large_image",
          image: "/og.png",
        },
      },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      {
        rel: "icon",
        type: "image/png",
        href: "/favicon-96x96.png",
        sizes: "96x96",
      },
      {
        rel: "icon",
        type: "image/svg+xml",
        href: "/favicon.svg",
      },
      {
        rel: "shortcut icon",
        href: "/favicon.ico",
      },
      {
        rel: "apple-touch-icon",
        sizes: "180x180",
        href: "/apple-touch-icon.png",
      },
      {
        rel: "manifest",
        href: "/site.webmanifest",
      },
    ],
  }),
  validateSearch: (search) => searchparams.parse(search),
  errorComponent: SentryRouterErrorComponent,
  shellComponent: RootDocument,
});

function RootDocument({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-style="angled" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        <ThemeProvider defaultTheme="system" storageKey={AppConfig.themeStorageKey}>
          <TooltipProvider>
            <SentryErrorBoundary>{children}</SentryErrorBoundary>
            {import.meta.env.DEV && import.meta.env.VITE_E2E !== "true" ? (
              <TanstackDevtools />
            ) : null}
            <Toaster />
            <AnalyticsConsentBanner />
          </TooltipProvider>
        </ThemeProvider>
        <Scripts />
      </body>
    </html>
  );
}
