import { createFileRoute } from "@tanstack/react-router";

/**
 * Empty document prerendered at build time and used by Hosting as the fallback
 * for client-only routes. It has no page markup, so the client router mounts
 * without trying to hydrate the landing page on every SPA URL.
 */
export const Route = createFileRoute("/spa-shell/")({
  ssr: false,
  component: () => null,
});
