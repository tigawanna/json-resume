import { AppConfig } from "@/utils/system";

export const privacyPolicy = {
  title: "Privacy Policy",
  lastUpdated: "November 30, 2026",
  intro:
    "CraVfted is local-first. Your résumé library lives in your browser until you choose to sync or to send a prompt to a model. This policy explains what that means for the website, the editor, and the PDFs you export.",
  sections: [
    {
      heading: "Who we are",
      body: `CraVfted (“we”, “us”) is a structured résumé workspace. You keep roles, bullets, skills and related records as data, tailor them with a language model you connect, and export a PDF. Contact: ${AppConfig.email}.`,
    },
    {
      heading: "Data that stays on your device",
      body: "Résumés, jobs, cover letters, application answers and the rest of the library are stored in a local database in your browser. Editing, search and PDF rendering run on your device. We do not receive that library merely because you opened the app.",
    },
    {
      heading: "What you send to a model",
      body: "If you paste an API key and send a prompt, the text you attach — including a job description or résumé excerpts — goes to the model provider you chose (for example OpenRouter). That provider’s privacy policy applies to that request. We do not use your prompts to train our own models.",
    },
    {
      heading: "Accounts and sync",
      body: "If you create an account or turn on sync, we store the account details needed to sign you in (such as your email and session) and the events required to copy your library between your devices. Sync is optional.",
    },
    {
      heading: "PDFs you export",
      body: "A downloaded PDF is a file on your computer. The export is built as selectable text with ordinary section headings so applicant tracking systems can read it. We do not keep a copy of that file on a server as part of export.",
    },
    {
      heading: "Analytics and cookies",
      body: "With your permission, we use Firebase Analytics (Google Analytics for Firebase) to understand which pages are used and how often errors occur. It records page views (a route path and page URL), a single coarse `app_error` signal (route ID, error category and a scrubbed, shortened message), and — while you are signed in — your pseudonymous Firebase user ID. It does not receive résumé content, cover letters, prompts, API keys, email addresses or names. Firebase may use cookies and similar device identifiers to measure usage, and Google processes approximate location derived from an IP address. We do not use Analytics for advertising. Analytics is off until you accept it, and is disabled in development and tests.",
    },
    {
      heading: "Your analytics choices",
      body: "The cookie banner lets you accept or decline analytics. Your choice is stored in your browser's local storage under `cravfted.analytics-consent`, and you can change it at any time from the “Cookie settings” link in the footer or sidebar. Declining turns collection off; it does not affect editing, export, sign-in or sync. You can also block or delete cookies in your browser, or use Google's Analytics opt-out browser add-on.",
    },
    {
      heading: "What we do not do",
      body: "We do not sell your library and we do not run advertising trackers on the editor. Error signals contain diagnostic details such as the route and error category, not the full text of your résumé. Sentry receives fuller error diagnostics when enabled; it is separate from Analytics and is not used for advertising.",
    },
    {
      heading: "Contact",
      body: `To ask about this policy or request deletion of an account, email ${AppConfig.email}.`,
    },
  ],
} as const;
