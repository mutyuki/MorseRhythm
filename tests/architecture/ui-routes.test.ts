import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const ROOT = "apps/web/src";

function filesUnder(dir: string, extension: string): string[] {
  const result: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      result.push(...filesUnder(full, extension));
    } else if (full.endsWith(extension)) {
      result.push(full);
    }
  }
  return result;
}

describe("画面とadminの境界", () => {
  it("screensはdebug-uiをimportせず、debug-uiはadminからのみimportされる", () => {
    const screens = filesUnder(join(ROOT, "screens"), ".svelte").map((file) => ({
      file,
      source: readFileSync(file, "utf8"),
    }));
    for (const { file, source } of screens) {
      expect(source, file).not.toMatch(/from "\.\.\/debug-ui\//u);
      expect(source, file).not.toMatch(/from "\.\.\/bootstrap\//u);
    }

    const importers = filesUnder(ROOT, ".svelte")
      .filter((file) => !file.includes("/debug-ui/"))
      .filter((file) => readFileSync(file, "utf8").includes("debug-ui/"));
    for (const file of importers) {
      expect(file).toContain("/admin/");
    }
  });
});
