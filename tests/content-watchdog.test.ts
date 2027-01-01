import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

it.each(["apps", "automate"])("skips unchanged %s URLs and coalesces navigation", async (app) => {
  const location = {
    href:
      app === "apps"
        ? "https://org.crm17.dynamics.com/main.aspx"
        : "https://make.powerautomate.com/",
  };
  const requestAnimationFrame = vi.fn(() => 1);
  const mutations = vi.fn();
  vi.stubGlobal("window", {
    location,
    requestAnimationFrame,
    addEventListener: vi.fn(),
    setInterval: vi.fn(),
    setTimeout: vi.fn(),
  });
  vi.stubGlobal("document", { documentElement: {} });
  vi.stubGlobal(
    "MutationObserver",
    class {
      constructor(callback: () => void) {
        mutations.mockImplementation(callback);
      }
      observe() {}
    },
  );
  vi.stubGlobal("chrome", {
    runtime: { sendMessage: vi.fn().mockResolvedValue(undefined) },
    storage: {
      sync: { get: vi.fn().mockResolvedValue({ powerAppsHiddenFields: "show" }) },
      onChanged: { addListener: vi.fn() },
    },
  });

  if (app === "apps") await import("../src/content-powerapps");
  else await import("../src/content");

  mutations();
  expect(requestAnimationFrame).not.toHaveBeenCalled();
  location.href += "#next";
  mutations();
  mutations();
  expect(requestAnimationFrame).toHaveBeenCalledTimes(1);
});
