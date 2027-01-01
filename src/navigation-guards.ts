// A bare suffix also matches unrelated domains ending in the same characters.
export const POWER_AUTOMATE_URL_FILTERS: chrome.events.UrlFilter[] = [
  { hostEquals: "powerautomate.com", schemes: ["https"] },
  { hostSuffix: ".powerautomate.com", schemes: ["https"] },
  { hostEquals: "flow.microsoft.com", schemes: ["https"] },
];

/** Minimal shape for `webNavigation` callback details (main frame only). */
type MainFrameDetailsLike = {
  frameId?: number;
  tabId?: number;
};

export function isMainFrameTabNavigation(details: MainFrameDetailsLike): boolean {
  return (
    details.frameId === 0 && typeof details.tabId === "number" && Number.isFinite(details.tabId)
  );
}

const MAX_REPEATED_REDIRECTS = 3;
const REPEATED_REDIRECT_WINDOW_MS = 60_000;

/**
 * Stops endless reloads when a page removes the enforced parameters again after every redirect.
 * Allows a few redirects to the same target per tab, then refuses until the window has passed.
 */
export function createRedirectLimiter() {
  const recentByTabId = new Map<
    number,
    { target: string; times: number[]; expiry: ReturnType<typeof setTimeout> }
  >();

  return {
    allow(tabId: number, target: string, now: number): boolean {
      const previous = recentByTabId.get(tabId);
      const times =
        previous?.target === target
          ? previous.times.filter((time) => now - time < REPEATED_REDIRECT_WINDOW_MS)
          : [];
      const allowed = times.length < MAX_REPEATED_REDIRECTS;
      if (!allowed) return false;
      times.push(now);
      if (previous) clearTimeout(previous.expiry);
      const expiry = setTimeout(() => recentByTabId.delete(tabId), REPEATED_REDIRECT_WINDOW_MS);
      recentByTabId.set(tabId, { target, times, expiry });
      return true;
    },
    clear(tabId: number): void {
      const previous = recentByTabId.get(tabId);
      if (previous) clearTimeout(previous.expiry);
      recentByTabId.delete(tabId);
    },
  };
}
