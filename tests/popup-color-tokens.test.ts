import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

function readSource(relativePath: string): string {
  return readFileSync(join(repoRoot, relativePath), "utf8");
}

/**
 * Guardrail mirroring the monorepo's `packages/ui/src/ui-actions-wiring.test.ts`.
 *
 * The shared `@helvety/extension-chrome/extension-tokens.css` design tokens are full OKLCH colors.
 * Wrapping them in an `hsl()` color function (the pre-v3.7 pattern) emits invalid `hsl(oklch(...))`,
 * which browsers drop -> missing backgrounds and white/`currentColor` borders. Tokens must be
 * referenced directly from `@theme inline`, so Tailwind opacity modifiers can wrap them in `color-mix`.
 */
describe("popup color tokens (OKLCH-safe Tailwind mapping)", () => {
  it("maps design tokens without re-wrapping OKLCH values in hsl()", () => {
    const css = readSource("src/popup/index.css");
    expect(css).not.toContain("hsl(var(");
    expect(css).toContain("--color-border: var(--border);");
  });

  it("inlines token references so opacity modifiers follow the active theme", () => {
    expect(readSource("src/popup/index.css")).toContain("@theme inline {");
  });

  it("imports the shared OKLCH extension design tokens into the popup CSS entry", () => {
    const css = readSource("src/popup/index.css");
    expect(css).toContain("./chrome/extension-tokens.css");
  });
});
