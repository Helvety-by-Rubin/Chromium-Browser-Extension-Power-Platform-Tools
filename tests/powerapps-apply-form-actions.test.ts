import { afterEach, describe, expect, it, vi } from "vitest";

import { applyPowerAppsFormActionOnTab } from "../src/powerapps/apply-form-actions";
import { powerAppsFormActionInPage } from "../src/powerapps/xrm-page-script";

function chromeScriptingStub(executeScript: ReturnType<typeof vi.fn>): {
  scripting: { executeScript: ReturnType<typeof vi.fn> };
} {
  return { scripting: { executeScript } };
}

describe("applyPowerAppsFormActionOnTab", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns inject_no_result when no frame returns a result", async () => {
    const executeScript = vi.fn().mockResolvedValue([{ result: undefined }, { result: undefined }]);
    vi.stubGlobal("chrome", chromeScriptingStub(executeScript) as unknown as typeof chrome);

    const result = await applyPowerAppsFormActionOnTab(9, "unlock");
    expect(result.ok).toBe(false);
    expect(result.error).toBe("inject_no_result");
    expect(result.framesChecked).toBe(2);
    expect(result.detail).toContain("2 frame(s)");
    expect(executeScript).toHaveBeenCalledWith({
      target: { tabId: 9, allFrames: true },
      world: "MAIN",
      func: powerAppsFormActionInPage,
      args: ["unlock"],
    });
  });

  it("picks the frame with the highest unhidden count", async () => {
    const executeScript = vi
      .fn()
      .mockResolvedValue([
        { result: { ok: true, action: "unhide", unhidden: 1 } },
        { result: { ok: true, action: "unhide", unhidden: 5 } },
        { result: { ok: false, action: "unhide", error: "no_form_context" } },
      ]);
    vi.stubGlobal("chrome", chromeScriptingStub(executeScript) as unknown as typeof chrome);

    const result = await applyPowerAppsFormActionOnTab(2, "unhide");
    expect(result).toEqual({
      ok: true,
      action: "unhide",
      unhidden: 5,
      framesChecked: 3,
    });
  });

  it("prefers no_form_context over no_controls_updated when no frame succeeds", async () => {
    const executeScript = vi
      .fn()
      .mockResolvedValue([
        { result: { ok: false, action: "unlock", error: "no_controls_updated" } },
        { result: { ok: false, action: "unlock", error: "no_form_context" } },
      ]);
    vi.stubGlobal("chrome", chromeScriptingStub(executeScript) as unknown as typeof chrome);

    const result = await applyPowerAppsFormActionOnTab(4, "unlock");
    expect(result.ok).toBe(false);
    expect(result.error).toBe("no_form_context");
    expect(result.framesChecked).toBe(2);
  });

  it("returns host_not_permitted when executeScript rejects with a host access error", async () => {
    const executeScript = vi
      .fn()
      .mockRejectedValue(
        new Error(
          'Cannot access contents of url "https://oms-test.crm17.dynamics.com/main.aspx". Extension manifest must request permission to access this host.',
        ),
      );
    vi.stubGlobal("chrome", chromeScriptingStub(executeScript) as unknown as typeof chrome);

    const result = await applyPowerAppsFormActionOnTab(7, "unlock");
    expect(result.error).toBe("host_not_permitted");
    expect(result.detail).toContain("Cannot access contents of url");
  });

  it("returns injection_failed with detail when executeScript rejects", async () => {
    const executeScript = vi.fn().mockRejectedValue(new Error("No tab with id: 99"));
    vi.stubGlobal("chrome", chromeScriptingStub(executeScript) as unknown as typeof chrome);

    const result = await applyPowerAppsFormActionOnTab(99, "unhide");
    expect(result.ok).toBe(false);
    expect(result.error).toBe("injection_failed");
    expect(result.detail).toContain("No tab with id: 99");
  });

  it("ignores frames that returned null", async () => {
    const executeScript = vi
      .fn()
      .mockResolvedValue([
        { result: null },
        { result: { ok: true, action: "unhide", unhidden: 2 } },
      ]);
    vi.stubGlobal("chrome", chromeScriptingStub(executeScript) as unknown as typeof chrome);

    const result = await applyPowerAppsFormActionOnTab(5, "unhide");
    expect(result).toEqual({ ok: true, action: "unhide", unhidden: 2, framesChecked: 2 });
  });

  it("returns inject_no_result with zero-frame detail when executeScript returns empty", async () => {
    const executeScript = vi.fn().mockResolvedValue([]);
    vi.stubGlobal("chrome", chromeScriptingStub(executeScript) as unknown as typeof chrome);

    const result = await applyPowerAppsFormActionOnTab(1, "unhide");
    expect(result.error).toBe("inject_no_result");
    expect(result.framesChecked).toBe(0);
    expect(result.detail).toContain("No frames were injected");
  });
});
