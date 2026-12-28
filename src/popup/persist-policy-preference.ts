import type { EnforcementPreference } from "../constants";
import { POWER_AUTOMATE_PERSIST_STATUS } from "./persist-status-messages";
import { reloadFocusedTargetTabIfApplicable } from "./reload-focused-target-tab";

type PersistPolicyMountRef = { current: boolean };

/**
 * Writes policy keys to `chrome.storage.sync`, then optionally reloads the focused flow/run tab.
 * Used by the Power Automate popup tab for flow designer (`enforcedV3`) and survey (`v3surveyEnabled`)
 * saves — keeps one implementation for notification messages (`persist-status-messages.ts`),
 * busy flags, and error handling (including reload outcome status text).
 */
export async function persistPolicyPreferenceAndOptionalReload(options: {
  storagePatch: Record<string, string>;
  /** Called after a successful sync write, so survey saves see up-to-date flow designer mode from refs. */
  getReloadPreference: () => EnforcementPreference;
  mountedRef: PersistPolicyMountRef;
  beginSyncWrite: () => void;
  endSyncWrite: () => void;
  clearPendingStatusDismiss: () => void;
  setStatus: (message: string) => void;
  setIsTargetTabReloadBusy: (busy: boolean) => void;
  resyncFromStorage: () => Promise<void>;
  scheduleStatusClear: (clearAfterMs: number) => void;
  onResyncHardFailure: () => void;
}): Promise<void> {
  const {
    storagePatch,
    getReloadPreference,
    mountedRef,
    beginSyncWrite,
    endSyncWrite,
    clearPendingStatusDismiss,
    setStatus,
    setIsTargetTabReloadBusy,
    resyncFromStorage,
    scheduleStatusClear,
    onResyncHardFailure,
  } = options;

  clearPendingStatusDismiss();
  beginSyncWrite();
  setStatus(POWER_AUTOMATE_PERSIST_STATUS.saving);
  let statusAutoDismissMs = 2000;
  let storageOk = false;
  try {
    await chrome.storage.sync.set(storagePatch);
    storageOk = true;
  } catch {
    if (!mountedRef.current) {
      return;
    }
    statusAutoDismissMs = 2000;
    try {
      await resyncFromStorage();
    } catch {
      if (mountedRef.current) {
        onResyncHardFailure();
      }
    }
    if (mountedRef.current) {
      setStatus(POWER_AUTOMATE_PERSIST_STATUS.saveFailed);
    }
  } finally {
    endSyncWrite();
  }

  if (!mountedRef.current) {
    return;
  }

  if (!storageOk) {
    scheduleStatusClear(statusAutoDismissMs);
    return;
  }

  const reloadPreference = getReloadPreference();
  let tabReloaded = false;
  if (reloadPreference !== "off") {
    setStatus(POWER_AUTOMATE_PERSIST_STATUS.refreshing);
    setIsTargetTabReloadBusy(true);
    try {
      tabReloaded = await reloadFocusedTargetTabIfApplicable(reloadPreference);
    } finally {
      if (mountedRef.current) {
        setIsTargetTabReloadBusy(false);
      }
    }
  }

  if (!mountedRef.current) {
    return;
  }
  if (reloadPreference === "off") {
    setStatus(POWER_AUTOMATE_PERSIST_STATUS.saved);
  } else if (tabReloaded) {
    setStatus(POWER_AUTOMATE_PERSIST_STATUS.savedReloaded);
    statusAutoDismissMs = 3800;
  } else {
    setStatus(POWER_AUTOMATE_PERSIST_STATUS.savedReloadPage);
  }
  scheduleStatusClear(statusAutoDismissMs);
}
