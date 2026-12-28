import {
  STORAGE_KEY_POWERAPPS_HIDDEN_FIELDS,
  STORAGE_KEY_POWERAPPS_READ_ONLY,
  type PowerAppsHiddenFieldsMode,
  type PowerAppsReadOnlyMode,
} from "../constants";
import { POWER_APPS_PERSIST_STATUS } from "./persist-status-messages";

type PersistPowerAppsMountRef = { current: boolean };

/**
 * Writes Power Apps enforcement keys to `chrome.storage.sync` immediately, so closing the popup
 * during an earlier apply cannot drop the choice; status and apply run through `enqueue`.
 * Background listeners fan out apply to all supported Power Apps host tabs; an optional callback
 * applies the resulting active preferences to the active tab for popup feedback. Apply is skipped
 * only when both resulting preferences are inactive.
 */
export async function persistPowerAppsPreference(options: {
  hidden: PowerAppsHiddenFieldsMode;
  readOnly: PowerAppsReadOnlyMode;
  mountedRef: PersistPowerAppsMountRef;
  beginSyncWrite: () => void;
  endSyncWrite: () => void;
  clearPendingStatusDismiss: () => void;
  setStatus: (message: string) => void;
  resyncFromStorage: () => Promise<void>;
  scheduleStatusClear: (clearAfterMs: number) => void;
  onAfterSave?: () => Promise<void>;
  enqueue: (work: () => Promise<void>) => Promise<void>;
}): Promise<void> {
  const {
    hidden,
    readOnly,
    mountedRef,
    beginSyncWrite,
    endSyncWrite,
    clearPendingStatusDismiss,
    setStatus,
    resyncFromStorage,
    scheduleStatusClear,
    onAfterSave,
    enqueue,
  } = options;

  const saved = chrome.storage.sync
    .set({
      [STORAGE_KEY_POWERAPPS_HIDDEN_FIELDS]: hidden,
      [STORAGE_KEY_POWERAPPS_READ_ONLY]: readOnly,
    })
    .then(
      () => true,
      () => false,
    );

  await enqueue(async () => {
    clearPendingStatusDismiss();
    beginSyncWrite();
    setStatus(POWER_APPS_PERSIST_STATUS.saving);

    const storageOk = await saved;
    endSyncWrite();

    if (!mountedRef.current) {
      return;
    }

    if (!storageOk) {
      try {
        await resyncFromStorage();
      } catch {
        /* storage unreadable; the failure status below still applies */
      }
      if (mountedRef.current) {
        setStatus(POWER_APPS_PERSIST_STATUS.saveFailed);
        scheduleStatusClear(4000);
      }
      return;
    }

    if (onAfterSave) {
      setStatus(POWER_APPS_PERSIST_STATUS.applying);
      try {
        await onAfterSave();
      } catch {
        if (mountedRef.current) {
          setStatus(POWER_APPS_PERSIST_STATUS.applyFailed);
          scheduleStatusClear(4000);
        }
        return;
      }
    } else {
      setStatus(POWER_APPS_PERSIST_STATUS.saved);
      scheduleStatusClear(2000);
      return;
    }

    if (mountedRef.current) {
      scheduleStatusClear(4000);
    }
  });
}
