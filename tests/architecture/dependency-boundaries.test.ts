import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";
import type { BoundaryViolation, SourceFile } from "./dependency-boundaries.js";
import { findDependencyBoundaryViolations } from "./dependency-boundaries.js";

const TEST_DIR = fileURLToPath(new URL(".", import.meta.url));
const REPO_ROOT = fileURLToPath(new URL("../../", import.meta.url));

function readFixture(relativePath: string, simulatedPath: string): SourceFile {
  return {
    path: simulatedPath,
    source: readFileSync(join(TEST_DIR, "fixtures", relativePath), "utf8"),
  };
}

function collectSources(directory: string): SourceFile[] {
  const files: SourceFile[] = [];
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) {
      if (entry === "node_modules" || entry === "dist") {
        continue;
      }
      files.push(...collectSources(path));
      continue;
    }
    if (entry.endsWith(".ts") || entry.endsWith(".svelte")) {
      files.push({ path, source: readFileSync(path, "utf8") });
    }
  }
  return files;
}

function rulesOf(violations: readonly BoundaryViolation[]): string[] {
  return violations.map((violation) => violation.rule).sort();
}

describe("依存境界の検査", () => {
  it("準拠fixture（application が domain の型だけを import）は違反0件", () => {
    const files = [
      readFixture(
        "compliant/application-uses-domain.ts",
        "packages/application/src/__fixtures__/uses-domain.ts"
      ),
    ];
    expect(findDependencyBoundaryViolations(files)).toEqual([]);
  });

  it("domain の svelte import を1件の違反として報告する", () => {
    const files = [
      readFixture(
        "violating/domain-imports-svelte.ts",
        "packages/domain/src/__fixtures__/imports-svelte.ts"
      ),
    ];
    const violations = findDependencyBoundaryViolations(files);
    expect(violations).toHaveLength(1);
    expect(violations[0]?.rule).toBe("environment-import");
    expect(violations[0]?.path).toBe(
      "packages/domain/src/__fixtures__/imports-svelte.ts"
    );
  });

  it("packages/server-runtime の Hono import を環境境界として報告する", () => {
    const files = [
      readFixture(
        "violating/server-runtime-imports-hono.ts",
        "packages/server-runtime/src/__fixtures__/imports-hono.ts"
      ),
    ];
    expect(rulesOf(findDependencyBoundaryViolations(files))).toEqual([
      "hono-outside-server",
    ]);
  });

  it("apps/web からの @morse/domain 直接 import を報告する", () => {
    const files = [
      readFixture(
        "violating/web-imports-domain.ts",
        "apps/web/src/__fixtures__/imports-domain.ts"
      ),
    ];
    expect(rulesOf(findDependencyBoundaryViolations(files))).toEqual([
      "ui-domain-import",
    ]);
  });

  it("node:* import を環境依存として報告する", () => {
    const files = [
      readFixture(
        "violating/application-imports-node.ts",
        "packages/application/src/__fixtures__/imports-node.ts"
      ),
    ];
    expect(rulesOf(findDependencyBoundaryViolations(files))).toEqual([
      "environment-import",
    ]);
  });

  it("Date.now / performance.now をグローバル時計として報告する", () => {
    const files = [
      readFixture(
        "violating/domain-uses-clock.ts",
        "packages/domain/src/__fixtures__/uses-clock.ts"
      ),
    ];
    const violations = findDependencyBoundaryViolations(files);
    expect(
      violations.every((violation) => violation.rule === "wall-clock")
    ).toBe(true);
    expect(violations).toHaveLength(2);
  });

  it("DOM 型（AudioContext）を環境依存として報告する", () => {
    const files = [
      readFixture(
        "violating/domain-uses-dom.ts",
        "packages/domain/src/__fixtures__/uses-dom.ts"
      ),
    ];
    expect(rulesOf(findDependencyBoundaryViolations(files))).toEqual([
      "dom-global",
    ]);
  });

  it("実ソースの domain / application / web に違反が0件", () => {
    const files = [
      ...collectSources(join(REPO_ROOT, "packages", "domain", "src")),
      ...collectSources(join(REPO_ROOT, "packages", "application", "src")),
      ...collectSources(join(REPO_ROOT, "apps", "web", "src")),
    ];
    const violations = findDependencyBoundaryViolations(files);
    expect(violations).toEqual([]);
  });
});
