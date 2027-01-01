import { describe, expect, it, vi } from "vitest";
import {
  POWER_AUTOMATE_URL_FILTERS,
  createRedirectLimiter,
  isMainFrameTabNavigation,
} from "../src/navigation-guards";

describe("isMainFrameTabNavigation", () => {
  it("accepts main frame with numeric tab id", () => {
    expect(isMainFrameTabNavigation({ frameId: 0, tabId: 42 })).toBe(true);
  });

  it("rejects subframes", () => {
    expect(isMainFrameTabNavigation({ frameId: 1, tabId: 42 })).toBe(false);
  });

  it("rejects undefined frame id (not main frame)", () => {
    expect(isMainFrameTabNavigation({ tabId: 42 })).toBe(false);
  });

  it("rejects missing or non-numeric tab id", () => {
    expect(isMainFrameTabNavigation({ frameId: 0 })).toBe(false);
    expect(isMainFrameTabNavigation({ frameId: 0, tabId: undefined })).toBe(false);
    expect(isMainFrameTabNavigation({ frameId: 0, tabId: NaN })).toBe(false);
  });

  it("rejects string tab id (Chrome always supplies a number)", () => {
    expect(isMainFrameTabNavigation({ frameId: 0, tabId: "1" as unknown as number })).toBe(false);
  });
});

describe("createRedirectLimiter", () => {
  it("stops repeated redirects to the same target until the window has passed", () => {
    const limiter = createRedirectLimiter();
    expect([0, 5_000, 10_000].map((now) => limiter.allow(1, "a", now))).toEqual([true, true, true]);
    expect(limiter.allow(1, "a", 15_000)).toBe(false);
    expect(limiter.allow(1, "a", 59_999)).toBe(false);
    expect(limiter.allow(1, "a", 60_000)).toBe(true);
  });

  it("does not limit other tabs, other targets, or a tab that was cleared", () => {
    const limiter = createRedirectLimiter();
    for (let i = 0; i < 4; i += 1) {
      limiter.allow(1, "a", i);
    }
    expect(limiter.allow(1, "a", 5)).toBe(false);
    expect(limiter.allow(2, "a", 5)).toBe(true);
    expect(limiter.allow(1, "b", 5)).toBe(true);
    for (let i = 0; i < 4; i += 1) {
      limiter.allow(3, "a", i);
    }
    limiter.clear(3);
    expect(limiter.allow(3, "a", 5)).toBe(true);
  });
});

it("limits navigation events to HTTPS on Power Automate hosts", () => {
  expect(POWER_AUTOMATE_URL_FILTERS).toEqual([
    { hostEquals: "powerautomate.com", schemes: ["https"] },
    { hostSuffix: ".powerautomate.com", schemes: ["https"] },
    { hostEquals: "flow.microsoft.com", schemes: ["https"] },
  ]);
});

it("forgets idle redirect targets and cancels cleanup when a tab closes", () => {
  vi.useFakeTimers();
  try {
    const limiter = createRedirectLimiter();
    for (let i = 0; i < 3; i++) limiter.allow(1, "a", i);
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(60_000);
    expect(limiter.allow(1, "a", 4)).toBe(true);
    limiter.clear(1);
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});
