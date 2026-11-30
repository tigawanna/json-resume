import { clientEnv } from "@/lib/env/client-env";
import { openConsentSettings } from "@/modules/analytics/consent";
import { AppConfig } from "@/utils/system";
import { Link } from "@tanstack/react-router";

import { BRAND, FOOTER_COLUMNS } from "./content";

export function LandingFooter() {
  return (
    <footer className="border-t border-border/50">
      <div className="mx-auto w-full max-w-360 border-x border-border/50">
        <div className="grid grid-cols-1 gap-10 px-6 py-12 md:grid-cols-12 md:px-12 md:py-16">
          <div className="md:col-span-6">
            <Link to="/" aria-label={AppConfig.name} className="flex items-center gap-2">
              <span className="flex size-7 items-center justify-center bg-primary/10 text-primary ring-1 ring-primary/40">
                <AppConfig.icon className="size-4" />
              </span>
              <span className="font-mono text-xs font-medium tracking-[0.2em] text-base-content uppercase">
                {BRAND}
              </span>
            </Link>
            <p className="mt-4 max-w-[36ch] text-sm leading-relaxed text-muted-foreground">
              Your experience lives as one connected history, ready to tell the right version of
              itself for every role. Résumés, cover letters and applications, all local-first and
              open source.
            </p>
            <p className="mt-6 font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
              Built with TanStack Start · MIT
            </p>
          </div>

          {FOOTER_COLUMNS.map((column) => (
            <div key={column.title} className="md:col-span-2">
              <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-primary">
                {column.title}
              </p>
              <ul className="mt-4 space-y-2">
                {column.links.map((link) => (
                  <li key={link}>
                    <a
                      href="#"
                      className="text-sm text-muted-foreground transition-colors hover:text-base-content"
                    >
                      {link}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="flex flex-col gap-3 border-t border-border/50 px-6 py-4 font-mono text-xs text-muted-foreground md:flex-row md:items-center md:justify-between md:px-12">
          <span>
            © {new Date().getFullYear()} {BRAND}
          </span>
          <nav aria-label="Legal" className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <Link to="/privacy" className="transition-colors hover:text-base-content">
              Privacy policy
            </Link>
            <Link to="/terms" className="transition-colors hover:text-base-content">
              Terms of service
            </Link>
            {clientEnv.VITE_FIREBASE_ANALYTICS_ENABLED === "true" ? (
              <button
                type="button"
                onClick={openConsentSettings}
                className="transition-colors hover:text-base-content"
              >
                Cookie settings
              </button>
            ) : null}
          </nav>
        </div>
      </div>
    </footer>
  );
}
