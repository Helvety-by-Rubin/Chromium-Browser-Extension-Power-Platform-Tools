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
  const recentByTabId = new Map<number, { target: string; times: number[] }>();

  return {
    allow(tabId: number, target: string, now: number): boolean {
      const previous = recentByTabId.get(tabId);
      const times =
        previous?.target === target
          ? previous.times.filter((time) => now - time < REPEATED_REDIRECT_WINDOW_MS)
          : [];
      const allowed = times.length < MAX_REPEATED_REDIRECTS;
      if (allowed) {
        times.push(now);
      }
      recentByTabId.set(tabId, { target, times });
      return allowed;
    },
    clear(tabId: number): void {
      recentByTabId.delete(tabId);
    },
  };
}
