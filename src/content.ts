/**
 * Power Automate URL canonicalizer (content script).
 * When enforcement is active (not `off`), applies the same policy as the service worker: normalizes
 * flow/run URLs to the stored `v3` value. Survey handling follows sync `v3surveyEnabled` (**Hide:**
 * default sync `"false"`, sets `v3survey=false` and adds it if missing; **Show:** sync `"true"`,
 * normalizes existing `v3survey` keys to `true` only and does not add the param when absent).
 * When paused (`off`), canonicalization is a no-op and short-lived polling/observer are not started.
 * While the fallback `MutationObserver` is active, its callbacks are coalesced with `requestAnimationFrame`
 * so rapid DOM mutations do not each synchronously re-run URL logic.
 * Assigns `globalThis.PowerAutomateUrlPolicy` for optional DevTools inspection (same implementation as
 * `./url-policy`; this bundle has its own module instance, configured from storage like the service worker).
 */
import {
  parseEnforcementPreference,
  parseV3SurveyEnabled,
  STORAGE_KEY_ENFORCED_V3,
  STORAGE_KEY_V3SURVEY_ENABLED,
  SYNC_POLICY_KEYS,
} from "./constants";
import { isConfiguratorSyncChange } from "./storage-sync";
import { PowerAutomateUrlPolicy } from "./url-policy";

(
  globalThis as typeof globalThis & { PowerAutomateUrlPolicy?: typeof PowerAutomateUrlPolicy }
).PowerAutomateUrlPolicy = PowerAutomateUrlPolicy;

let fallbackTimerId: number | null = null;
let fallbackStopTimerId: number | null = null;
let fallbackObserver: MutationObserver | null = null;
/** Coalesces MutationObserver callbacks to one canonicalization per animation frame (main-thread). */
let observerCanonicalRafId: number | null = null;
let lastEnforcedHref = "";

function scheduleCanonicalFromMutationObserver(): void {
  if (observerCanonicalRafId !== null || window.location.href === lastEnforcedHref) {
    return;
  }
  observerCanonicalRafId = window.requestAnimationFrame(() => {
    observerCanonicalRafId = null;
    enforceCanonicalUrlOnCurrentPage();
  });
}

function enforceCanonicalUrlOnCurrentPage(): boolean {
  const currentHref = window.location.href;
  if (currentHref === lastEnforcedHref) {
    return false;
  }

  if (!PowerAutomateUrlPolicy.isTargetUrl(currentHref)) {
    lastEnforcedHref = currentHref;
    return false;
  }

  const nextUrl = PowerAutomateUrlPolicy.canonicalizeToEnforced(currentHref);
  if (!nextUrl) {
    lastEnforcedHref = currentHref;
    return false;
  }

  lastEnforcedHref = nextUrl;

  window.history.replaceState(window.history.state, "", nextUrl);
  return true;
}

function stopShortLivedFallback(): void {
  if (fallbackTimerId !== null) {
    window.clearInterval(fallbackTimerId);
    fallbackTimerId = null;
  }
  if (fallbackStopTimerId !== null) {
    window.clearTimeout(fallbackStopTimerId);
    fallbackStopTimerId = null;
  }
  if (fallbackObserver) {
    fallbackObserver.disconnect();
    fallbackObserver = null;
  }
  if (observerCanonicalRafId !== null) {
    window.cancelAnimationFrame(observerCanonicalRafId);
    observerCanonicalRafId = null;
  }
}

function startShortLivedFallback(): void {
  stopShortLivedFallback();

  fallbackTimerId = window.setInterval(() => {
    enforceCanonicalUrlOnCurrentPage();
  }, 400);

  fallbackStopTimerId = window.setTimeout(() => {
    stopShortLivedFallback();
  }, 6000);

  try {
    fallbackObserver = new MutationObserver(() => {
      scheduleCanonicalFromMutationObserver();
    });

    fallbackObserver.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
  } catch {
    fallbackObserver = null;
  }
}

function startCanonicalizer(): void {
  enforceCanonicalUrlOnCurrentPage();
  if (!PowerAutomateUrlPolicy.isEnforcementPaused()) {
    startShortLivedFallback();
  }

  window.addEventListener("popstate", () => {
    enforceCanonicalUrlOnCurrentPage();
    if (!PowerAutomateUrlPolicy.isEnforcementPaused()) {
      startShortLivedFallback();
    }
  });
}

function applyPolicyFromSyncResult(result: {
  [STORAGE_KEY_ENFORCED_V3]?: unknown;
  [STORAGE_KEY_V3SURVEY_ENABLED]?: unknown;
}): void {
  PowerAutomateUrlPolicy.configure({
    preference: parseEnforcementPreference(result[STORAGE_KEY_ENFORCED_V3]),
    v3surveyEnabled: parseV3SurveyEnabled(result[STORAGE_KEY_V3SURVEY_ENABLED]),
  });
}

void chrome.storage.sync.get([...SYNC_POLICY_KEYS]).then((result) => {
  applyPolicyFromSyncResult(result);
  startCanonicalizer();
});

function afterPolicyAppliedFromStorage(): void {
  lastEnforcedHref = "";
  if (PowerAutomateUrlPolicy.isEnforcementPaused()) {
    stopShortLivedFallback();
  } else {
    enforceCanonicalUrlOnCurrentPage();
    startShortLivedFallback();
  }
}

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (!isConfiguratorSyncChange(areaName, changes as Record<string, unknown>)) {
    return;
  }
  void chrome.storage.sync.get([...SYNC_POLICY_KEYS]).then((result) => {
    applyPolicyFromSyncResult(result);
    afterPolicyAppliedFromStorage();
  });
});
