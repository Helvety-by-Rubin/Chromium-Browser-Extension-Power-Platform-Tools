/**
 * MV3 service worker: toggles DNR rulesets from sync `enforcedV3`, configures `PowerAutomateUrlPolicy`
 * from `enforcedV3` + `v3surveyEnabled`, updates the toolbar badge, and rewrites main-frame flow/run URLs
 * via `webNavigation` and `tabs.update` when enforcement is not paused. Static DNR JSON only adjusts `v3`;
 * `v3survey` (**Hide** / **Show**) uses the same URL policy as the content script.
 *
 * Power Apps: reads `powerAppsHiddenFields` / `powerAppsReadOnly` from sync and applies the
 * reveal-hidden / enable-disabled modes via `apply-preferences.ts` (`tabs.onUpdated`,
 * `storage.onChanged`, and messages from `content-powerapps.js`).
 *
 * Main-frame `webNavigation` listeners await `policyQueue.awaitReconcileCaughtUp()` before URL work so
 * URL handling waits for the initial `chrome.storage.sync` reconciliation attempt. If storage cannot be
 * read, the logged failure leaves module defaults in place (see `src/policy-load-queue.ts`).
 */
import {
  installPowerAppsRouter,
  onPowerAppsSyncStorageChanged,
} from "./background/powerapps-router";
import { installPowerAppsEnforcementListeners } from "./powerapps/apply-preferences";
import { applyToolbarBadgeForEnforcement } from "./action-badge";
import {
  parseEnforcementPreference,
  parseV3SurveyEnabled,
  STORAGE_KEY_ENFORCED_V3,
  STORAGE_KEY_V3SURVEY_ENABLED,
  SYNC_POLICY_KEYS,
  type EnforcementPreference,
} from "./constants";
import { buildUpdateRulesetOptions } from "./dnr-rulesets";
import { createRedirectLimiter, isMainFrameTabNavigation } from "./navigation-guards";
import { createPolicyLoadQueue } from "./policy-load-queue";
import { isConfiguratorSyncChange, isPowerAppsSyncChange } from "./storage-sync";
import { PowerAutomateUrlPolicy } from "./url-policy";

const redirectLimiter = createRedirectLimiter();

function enforceCanonicalOnTab(tabId: number, urlValue: string): void {
  const nextUrl = PowerAutomateUrlPolicy.canonicalizeToEnforced(urlValue);
  if (!nextUrl) {
    return;
  }

  const target = PowerAutomateUrlPolicy.getCanonicalKey(nextUrl) ?? nextUrl;
  if (!redirectLimiter.allow(tabId, target, Date.now())) {
    return;
  }

  void chrome.tabs.update(tabId, { url: nextUrl }).catch(() => {
    /* Tab closed before the redirect. */
  });
}

const POWER_AUTOMATE_URL_FILTERS: chrome.events.UrlFilter[] = [
  { hostSuffix: "powerautomate.com", schemes: ["https"] },
  { hostEquals: "flow.microsoft.com", schemes: ["https"] },
];

async function applyRulesetsForPreference(mode: EnforcementPreference): Promise<void> {
  const options = buildUpdateRulesetOptions(mode);
  try {
    await chrome.declarativeNetRequest.updateEnabledRulesets(options);
  } catch (error) {
    console.error(
      "[power-platform-configurator] declarativeNetRequest.updateEnabledRulesets failed",
      { mode, options, error },
    );
    throw error;
  }
}

async function reconcileFromStorage(): Promise<void> {
  try {
    const result = await chrome.storage.sync.get([...SYNC_POLICY_KEYS]);
    const preference = parseEnforcementPreference(result[STORAGE_KEY_ENFORCED_V3]);
    const surveyOn = parseV3SurveyEnabled(result[STORAGE_KEY_V3SURVEY_ENABLED]);
    PowerAutomateUrlPolicy.configure({ preference, v3surveyEnabled: surveyOn });
    applyToolbarBadgeForEnforcement(preference);
    await applyRulesetsForPreference(preference);
  } catch (error) {
    console.error("[power-platform-configurator] reconcileFromStorage failed", error);
  }
}

const policyQueue = createPolicyLoadQueue(reconcileFromStorage);

installPowerAppsRouter();
installPowerAppsEnforcementListeners();

async function handleMainFrameNavigation(
  details: chrome.webNavigation.WebNavigationFramedCallbackDetails,
): Promise<void> {
  await policyQueue.awaitReconcileCaughtUp();
  if (!isMainFrameTabNavigation(details)) {
    return;
  }
  enforceCanonicalOnTab(details.tabId, details.url);
}

chrome.webNavigation.onCommitted.addListener(
  (details) => {
    void handleMainFrameNavigation(details).catch((error) => {
      console.error("[power-platform-configurator] onCommitted handler failed", error);
    });
  },
  { url: POWER_AUTOMATE_URL_FILTERS },
);

chrome.webNavigation.onHistoryStateUpdated.addListener(
  (details) => {
    void handleMainFrameNavigation(details).catch((error) => {
      console.error("[power-platform-configurator] onHistoryStateUpdated handler failed", error);
    });
  },
  { url: POWER_AUTOMATE_URL_FILTERS },
);

chrome.tabs.onRemoved.addListener((tabId) => {
  redirectLimiter.clear(tabId);
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  const syncChanges = changes as Record<string, unknown>;
  if (isConfiguratorSyncChange(areaName, syncChanges)) {
    policyQueue.scheduleReconcile();
  }
  if (isPowerAppsSyncChange(areaName, syncChanges)) {
    onPowerAppsSyncStorageChanged();
  }
});

chrome.runtime.onInstalled.addListener(() => {
  policyQueue.scheduleReconcile();
  onPowerAppsSyncStorageChanged();
});
