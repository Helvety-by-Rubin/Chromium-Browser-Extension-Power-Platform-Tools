import { readFile, readdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

const AUTOMATION_DOC_PATHS = ["README.md", "docs/chrome-web-store.md"] as const;

const STALE_AUTOMATION_PHRASES = [
  ".github/workflows/release.yml",
  "softprops/action-gh-release",
  "Release workflow",
] as const;

describe("automation policy consistency", () => {
  it("ships CI as the only workflow, with read-only access", async () => {
    const workflowsPath = join(repoRoot, ".github", "workflows");
    expect(await readdir(workflowsPath)).toEqual(["ci.yml"]);

    const ci = await readFile(join(workflowsPath, "ci.yml"), "utf8");
    expect(ci).toMatch(/^permissions:\r?\n {2}contents: read\r?$/m);
    expect(ci).not.toMatch(/:\s*write\b/);
  });

  it("documents local-only releases and avoids stale release automation wording", async () => {
    for (const relativePath of AUTOMATION_DOC_PATHS) {
      const source = await readFile(join(repoRoot, relativePath), "utf8");

      for (const phrase of STALE_AUTOMATION_PHRASES) {
        expect(source, `${relativePath} contains stale phrase: ${phrase}`).not.toContain(phrase);
      }
    }

    const readme = await readFile(join(repoRoot, "README.md"), "utf8");
    expect(readme).toContain("npm run predeploy");
    expect(readme).toMatch(/local only/i);
    expect(readme).toMatch(/no release automation/i);
    expect(readme).toContain("automation-policy-consistency");
  });
});
