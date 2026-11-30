import { createFileRoute } from "@tanstack/react-router";

import { AppConfig } from "@/utils/system";
import { LandingPage } from "./-components/landing/LandingPage";

const siteUrl = AppConfig.url;
const ogImage = `${siteUrl}/og.png`;
const title = "CraVfted | One career. A thousand ways to tell it.";
const description =
  "Your experience is a network of skills, projects and accomplishments. CraVfted finds the parts that matter for each opportunity and assembles a résumé that fits. Every application builds on what came before.";

export const Route = createFileRoute("/")({
  // Prerendered at build time for SEO; the rest of the app is client-only.
  ssr: true,
  component: LandingPage,
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      {
        name: "keywords",
        content:
          "career graph, tailored resume, free resume builder for developers, ATS friendly PDF, JSON resume, software engineer resume",
      },
      { property: "og:type", content: "website" },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:image", content: ogImage },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      {
        property: "og:image:alt",
        content:
          "CraVfted turns one connected career history into a different, role-specific résumé for every opportunity.",
      },
      { property: "og:url", content: siteUrl },
      { property: "og:site_name", content: AppConfig.name },
      { property: "og:locale", content: "en_US" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: title },
      { name: "twitter:description", content: description },
      { name: "twitter:image", content: ogImage },
      { name: "twitter:site", content: "@tigawanna" },
      { name: "theme-color", content: "#267d42" },
      {
        "script:ld+json": {
          "@context": "https://schema.org",
          "@type": "WebPage",
          name: title,
          description,
          url: siteUrl,
          image: ogImage,
        },
      },
    ],
    links: [{ rel: "canonical", href: siteUrl }],
  }),
});
