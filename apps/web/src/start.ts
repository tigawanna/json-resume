import { sentryGlobalRequestMiddleware } from "@sentry/tanstackstart-react";
import { createStart } from "@tanstack/react-start";

export const startInstance = createStart(() => ({
  // Every route is client-rendered unless it explicitly opts into SSR for
  // build-time prerendering (the landing page and legal pages).
  defaultSsr: false,
  requestMiddleware: [sentryGlobalRequestMiddleware],
}));
