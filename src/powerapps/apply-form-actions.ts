/**
 * Requests `powerAppsFormActionInPage` in all permitted frames of a tab (MAIN world) and picks the
 * best returned result. Frames the browser will not expose to the extension are not inspected.
 * Used by `apply-preferences.ts` for global enforcement.
 * Surfaces `inject_no_result`, `host_not_permitted`, `injection_failed`, `framesChecked`, and `detail`
 * for apply pipeline diagnostics; popup notifications use `detail` only (no frame counts).
 */
import type { PowerAppsFormAction, PowerAppsFormActionResult } from "./constants";
import { powerAppsFormActionInPage } from "./xrm-page-script";

function pickBestFrameResult(
  action: PowerAppsFormAction,
  frameResults: PowerAppsFormActionResult[],
  framesChecked: number,
): PowerAppsFormActionResult {
  const okResults = frameResults.filter((r) => r.ok);
  if (okResults.length === 0) {
    const noForm = frameResults.find((r) => r.error === "no_form_context");
    if (noForm) {
      return { ...noForm, framesChecked };
    }
    const noUpdate = frameResults.find((r) => r.error === "no_controls_updated");
    if (noUpdate) {
      return { ...noUpdate, framesChecked };
    }
    return (
      frameResults[0] ?? {
        ok: false,
        action,
        error: "injection_failed",
        framesChecked,
      }
    );
  }

  const best = okResults.reduce((prev, current) => {
    const bestCount = action === "unhide" ? (prev.unhidden ?? 0) : (prev.unlocked ?? 0);
    const currentCount = action === "unhide" ? (current.unhidden ?? 0) : (current.unlocked ?? 0);
    return currentCount > bestCount ? current : prev;
  });
  return { ...best, framesChecked };
}

function injectionFailure(
  action: PowerAppsFormAction,
  error: string,
  detail: string,
  framesChecked?: number,
): PowerAppsFormActionResult {
  return {
    ok: false,
    action,
    error,
    detail,
    framesChecked,
  };
}

export async function applyPowerAppsFormActionOnTab(
  tabId: number,
  action: PowerAppsFormAction,
): Promise<PowerAppsFormActionResult> {
  try {
    const injections = await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      world: "MAIN",
      func: powerAppsFormActionInPage,
      args: [action],
    });

    const framesChecked = injections?.length ?? 0;
    const frameResults = (injections ?? [])
      .map((entry) => entry.result as PowerAppsFormActionResult | null | undefined)
      .filter((r): r is PowerAppsFormActionResult => r != null);

    if (frameResults.length === 0) {
      const detail =
        framesChecked === 0
          ? "No frames were injected."
          : `Script did not return in ${framesChecked} frame(s) (check record form is open).`;
      return injectionFailure(action, "inject_no_result", detail, framesChecked);
    }

    return pickBestFrameResult(action, frameResults, framesChecked);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    const hostNotPermitted =
      detail.includes("Extension manifest must request permission") ||
      detail.includes("Cannot access contents of url");
    return injectionFailure(
      action,
      hostNotPermitted ? "host_not_permitted" : "injection_failed",
      detail,
    );
  }
}
