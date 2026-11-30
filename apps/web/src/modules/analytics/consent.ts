export type AnalyticsConsent = "accepted" | "declined";

export type ConsentState = {
  choice: AnalyticsConsent | null;
  bannerOpen: boolean;
};

const STORAGE_KEY = "cravfted.analytics-consent";
const serverState: ConsentState = { choice: null, bannerOpen: false };
const listeners = new Set<() => void>();

function readChoice(): AnalyticsConsent | null {
  if (typeof window === "undefined") return null;
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return value === "accepted" || value === "declined" ? value : null;
  } catch {
    return null;
  }
}

let state: ConsentState = { choice: readChoice(), bannerOpen: false };

function emit(): void {
  for (const listener of listeners) listener();
}

export function getConsentState(): ConsentState {
  return state;
}

/** Stable snapshot for SSR; consent is strictly a browser concept. */
export function getServerConsentState(): ConsentState {
  return serverState;
}

export function subscribeConsent(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function readAnalyticsConsent(): AnalyticsConsent | null {
  return state.choice;
}

export function revealConsentBanner(): void {
  if (state.choice !== null || state.bannerOpen) return;
  state = { ...state, bannerOpen: true };
  emit();
}

export function openConsentSettings(): void {
  state = { ...state, bannerOpen: true };
  emit();
}

export function closeConsentSettings(): void {
  if (!state.bannerOpen) return;
  state = { ...state, bannerOpen: false };
  emit();
}

export function chooseAnalyticsConsent({ consent }: { consent: AnalyticsConsent }): void {
  state = { choice: consent, bannerOpen: false };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, consent);
    } catch {
      // Storage can be blocked; the in-memory choice still applies this session.
    }
  }
  emit();
}
