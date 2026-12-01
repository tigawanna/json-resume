import { defineConfig } from "vite-plus";
import { devtools } from "@tanstack/devtools-vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { fileURLToPath, URL } from "url";
import { nitro } from "nitro/vite";

import tailwindcss from "@tailwindcss/vite";

// Landing, legal pages, and an empty document used as the static fallback for
// client-only routes are prebuilt. Everything else renders on the client
// (see defaultSsr in src/start.ts).
const PRERENDER_PATHS = new Set([
  "/",
  "/privacy",
  "/privacy/",
  "/terms",
  "/terms/",
  "/spa-shell",
  "/spa-shell/",
]);

const vercelHost =
  process.env.VITE_VERCEL_PROJECT_PRODUCTION_URL ||
  process.env.VERCEL_PROJECT_PRODUCTION_URL ||
  process.env.VITE_VERCEL_URL ||
  process.env.VERCEL_URL ||
  process.env.VITE_SITE_URL;
function resolveSiteUrl({ host }: { host: string | undefined }) {
  if (!host) return "https://cravfted.vercel.app";
  if (host.startsWith("http")) return host;
  return `https://${host}`;
}

const siteUrl = resolveSiteUrl({ host: vercelHost });

const config = defineConfig({
  define: {
    __SITE_URL__: JSON.stringify(siteUrl),
  },
  staged: { "*": "vp check --fix" },
  server: {
    host: "::",
    headers: {
      "Cross-Origin-Opener-Policy": "same-origin-allow-popups",
    },
    hmr: {
      // A transient dev-server error (e.g. a socket reset under load) puts the overlay
      // on every open page and blocks all pointer events until the test times out.
      overlay: process.env.VITE_E2E !== "true",
    },
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
    tsconfigPaths: true,
  },
  preview: {
    headers: {
      "Cross-Origin-Opener-Policy": "same-origin-allow-popups",
    },
  },
  build: {
    rolldownOptions: {
      // "use client" in deps (e.g. @base-ui) only matters for RSC, which this app doesn't use.
      onLog(level, log, defaultHandler) {
        if (log.code === "MODULE_LEVEL_DIRECTIVE") return;
        defaultHandler(level, log);
      },
    },
  },
  // Router 1.170 depends on @tanstack/react-store 0.11, which named-imports
  // a CJS shim. Prebundle it so the browser doesn't evaluate that shim raw.
  optimizeDeps: {
    include: [
      "@tanstack/react-router > @tanstack/react-store",
      "@tanstack/react-router > @tanstack/react-store > use-sync-external-store/shim/with-selector",
    ],
  },
  plugins: [
    devtools(),
    nitro(),
    // this is the plugin that enables path aliases
    tailwindcss(),
    tanstackStart({
      router: {
        routeToken: "layout", // <-- Add this line
      },
      prerender: {
        enabled: true,
        concurrency: 1,
        // Crawl public links, then keep only pages that render without a session.
        // Dashboard, admin, and dev routes live on a pathless layout, so a
        // `/dashboard` prefix check never matches them. Query variants such as
        // `/auth?returnTo=` are the same screen crawled from links.
        crawlLinks: false,
        filter: (page) => PRERENDER_PATHS.has(page.path),
      },
    }),
    viteReact({
      babel: {
        plugins: ["babel-plugin-react-compiler"],
      },
    }),
  ],
});

export default config;
