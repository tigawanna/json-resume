export const BRAND = "CraVfted";

export const NAV_LINKS = [
  { label: "Workbench", href: "#workbench" },
  { label: "Career graph", href: "#career-graph" },
  { label: "How it works", href: "#how" },
  { label: "Privacy", href: "#control" },
  { label: "Pricing", href: "#pricing" },
  { label: "FAQ", href: "#faq" },
] as const;

export const HERO_STEPS = [
  { step: "01", title: "Your history, connected" },
  { step: "02", title: "Context changes relevance" },
  { step: "03", title: "A story that fits" },
] as const;

export const PROBLEM_PAIRS = [
  { before: "Six documents", after: "One connected history" },
  { before: "Copy-pasted bullets", after: "Reusable, tagged parts" },
  { before: "Disconnected résumés", after: "Tailored variations" },
] as const;

export const GRAPH_NODE_TYPES = [
  "Experiences",
  "Bullets",
  "Skills",
  "Projects",
  "Talks",
  "Summaries",
  "Applications",
  "Answers",
] as const;

export const GRAPH_POINTS = [
  {
    title: "Everything connects",
    body: "A project can demonstrate several skills. A responsibility can reveal a strength. An accomplishment can connect years of work.",
  },
  {
    title: "Every application builds on the last",
    body: "The posting, its status and the variation you sent become part of the context for the next one.",
  },
  {
    title: "Answers you have already given",
    body: "Recurring interview questions keep the answers you wrote, ready to reuse instead of rewriting.",
  },
  {
    title: "Gaps a posting reveals",
    body: "See what a role asks for that your history does not cover yet, so you know what to build next.",
  },
] as const;

export const ROLE_SELECTIONS: ReadonlyArray<{
  tag: string;
  title: string;
  body: string;
  chips: readonly string[];
  profile: string;
  bullets: readonly string[];
}> = [
  {
    tag: "Opportunity A",
    title: "Frontend Engineering Lead",
    body: "The parts of your history that come forward for this role.",
    chips: [
      "Architecture",
      "Mentorship",
      "React",
      "Technical leadership",
      "Testing",
      "Performance",
    ],
    profile:
      "Eight years building product surfaces, with a focus on architecture, testing and shared components.",
    bullets: [
      "Led the component library used across four product teams.",
      "Mentored engineers and raised coverage on the critical path.",
    ],
  },
  {
    tag: "Opportunity B",
    title: "Geospatial Software Engineer",
    body: "The same history, seen from another angle.",
    chips: ["Spatialite", "SQLite", "React Native", "GeoJSON", "Offline-first", "GIS"],
    profile: "Built offline-first mapping tools and spatial data pipelines for field teams.",
    bullets: [
      "Shipped GeoJSON pipelines on Spatialite and SQLite.",
      "Kept maps usable offline through native bridges.",
    ],
  },
];

export const CONTEXT_POINTS = [
  {
    tag: "Variations",
    body: "One history, many résumés. Each version is a set of picks, not another copy.",
  },
  {
    tag: "Hats",
    body: "Choose which summary, bullets and skills come forward for this posting.",
  },
  {
    tag: "Diff",
    body: "See what changed since the last message, then accept or undo it.",
  },
] as const;

export const GOVERN_POINTS = [
  "Local-first: your data lives in your browser and your database, not ours.",
  "Bring your own key: paste it once, set a usage cap in case it leaks.",
  "Export anytime: the JSON is never locked in.",
  "No hidden formatting: the preview is the same component tree the ATS-friendly PDF uses.",
] as const;

export const PRICING_TIERS = [
  {
    name: "Local",
    price: "Free",
    note: "The real offer today",
    features: [
      "Full editor, runs in your browser",
      "Any LLM, your key",
      "JSON + PDF export",
      "Event history you can browse and undo",
      "No account required",
    ],
    cta: "Open the editor",
    featured: true,
  },
  {
    name: "Pro",
    price: "Waitlist",
    note: "For what comes next",
    features: [
      "Everything in Local",
      "Sync across your devices",
      "Early access to new agents",
      "A say in what we build next",
    ],
    cta: "Join the waitlist",
    featured: false,
  },
] as const;

export const FAQ_ITEMS = [
  {
    question: "Is CraVfted just another résumé generator?",
    answer:
      "No. It is a reusable collection of connected experience. One career history produces different, role-specific résumés instead of six documents you have to keep in sync.",
  },
  {
    question: "Do I need an account?",
    answer:
      "No. The editor runs in your browser first. A hosted workspace is optional if you want sync across devices.",
  },
  {
    question: "How does the LLM tailoring work?",
    answer:
      "Paste a job posting. CraVfted saves it, forks the closest résumé, and reviews your bullets, skills, projects and saved answers to rebuild it around the role. You get a preview to keep editing, plus a cover letter and answers to the questions on the application site.",
  },
  {
    question: "Is my data sent anywhere?",
    answer:
      "Only the parts you attach to a prompt reach the model provider. The collection stays in your local database until you choose to sync.",
  },
  {
    question: "Can I export without this app?",
    answer:
      "Yes. The data is the standard JSON Resume schema, so any LLM can turn it into a finished résumé.",
  },
  {
    question: "What does it cost?",
    answer:
      "The app is MIT licensed and free to self-host. Pro is a waitlist, not a price: join it for early access when hosted sync opens.",
  },
] as const;

export const FOOTER_COLUMNS = [
  {
    title: "Product",
    links: ["Editor", "Library", "PDF export", "API"],
  },
  {
    title: "Resources",
    links: ["Docs", "JSON Resume schema", "Examples", "Changelog"],
  },
  {
    title: "More",
    links: ["GitHub", "llms.txt", "Sitemap", "Status"],
  },
] as const;
