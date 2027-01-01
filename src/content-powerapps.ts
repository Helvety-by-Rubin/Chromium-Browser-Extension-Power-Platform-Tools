/**
 * ISOLATED-world content script on Dataverse org hosts (`POWERAPPS_URL_PATTERNS` in
 * `powerapps/constants.ts`: one explicit pattern per CRM cluster, sovereign `.de` / `.us` / `.cn`
 * hosts, plus `apps.powerapps.com`). When sync prefs enable revealing hidden elements or enabling
 * disabled controls, asks the service worker to apply on startup, `popstate`, preference changes,
 * and URL changes caught by a short-lived poll/MutationObserver watchdog. Background
 * `tabs.onUpdated` also applies after completed tab loads.
 */
import { POWERAPPS_SYNC_KEYS, parsePowerAppsPreferencesFromSync } from "./constants";
import { isPowerAppsEnforcementActive } from "./powerapps/apply-preferences";
import { POWERAPPS_MESSAGE } from "./powerapps/constants";
import { getPowerAppsScheduleHrefKey } from "./powerapps/schedule-apply-key";
import { isPowerAppsSyncChange } from "./storage-sync";

function sendScheduleApply(): void {
  void chrome.runtime.sendMessage({ type: POWERAPPS_MESSAGE.SCHEDULE_APPLY }).catch(() => {
    /* Extension context invalidated or background unavailable. */
  });
}

let lastScheduledHrefKey = "";
let fallbackTimerId: number | null = null;
let fallbackStopTimerId: number | null = null;
let fallbackObserver: MutationObserver | null = null;
let observerScheduleRafId: number | null = null;

function scheduleApplyFromPage(): void {
  const href = window.location.href;
  if (href === lastScheduledHrefKey) {
    return;
  }
  const hrefKey = getPowerAppsScheduleHrefKey(href);
  if (hrefKey === lastScheduledHrefKey) {
    return;
  }
  lastScheduledHrefKey = hrefKey;
  sendScheduleApply();
}

function scheduleApplyFromMutationObserver(): void {
  if (observerScheduleRafId !== null || window.location.href === lastScheduledHrefKey) {
    return;
  }
  observerScheduleRafId = window.requestAnimationFrame(() => {
    observerScheduleRafId = null;
    scheduleApplyFromPage();
  });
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
  if (observerScheduleRafId !== null) {
    window.cancelAnimationFrame(observerScheduleRafId);
    observerScheduleRafId = null;
  }
}

function startShortLivedFallback(): void {
  stopShortLivedFallback();

  fallbackTimerId = window.setInterval(() => {
    scheduleApplyFromPage();
  }, 400);

  fallbackStopTimerId = window.setTimeout(() => {
    stopShortLivedFallback();
  }, 6000);

  try {
    fallbackObserver = new MutationObserver(() => {
      scheduleApplyFromMutationObserver();
    });

    fallbackObserver.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
  } catch {
    fallbackObserver = null;
  }
}

function startWatchdogIfEnforcementActive(
  prefs: ReturnType<typeof parsePowerAppsPreferencesFromSync>,
): void {
  if (!isPowerAppsEnforcementActive(prefs)) {
    stopShortLivedFallback();
    return;
  }

  lastScheduledHrefKey = "";
  scheduleApplyFromPage();
  startShortLivedFallback();
}

void chrome.storage.sync.get([...POWERAPPS_SYNC_KEYS]).then((result) => {
  const prefs = parsePowerAppsPreferencesFromSync(result as Record<string, unknown>);
  startWatchdogIfEnforcementActive(prefs);
});

window.addEventListener("popstate", () => {
  scheduleApplyFromPage();
  void chrome.storage.sync.get([...POWERAPPS_SYNC_KEYS]).then((result) => {
    const prefs = parsePowerAppsPreferencesFromSync(result as Record<string, unknown>);
    if (isPowerAppsEnforcementActive(prefs)) {
      startShortLivedFallback();
    }
  });
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (!isPowerAppsSyncChange(areaName, changes as Record<string, unknown>)) {
    return;
  }

  void chrome.storage.sync.get([...POWERAPPS_SYNC_KEYS]).then((result) => {
    const prefs = parsePowerAppsPreferencesFromSync(result as Record<string, unknown>);
    startWatchdogIfEnforcementActive(prefs);
  });
});
