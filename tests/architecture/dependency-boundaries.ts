/**
 * 依存境界の判定器。ファイルのパスとソースだけを受け取り、違反を返す。
 *
 * Domain / Application は Svelte・ws・node・DOM・グローバル時計へ依存しない。
 * 仮UI（apps/web）は domain を直接 import せず、application の公開契約だけを使う。
 */

/** 判定できる違反の種類。 */
export type BoundaryRule =
  | "environment-import"
  | "dom-global"
  | "wall-clock"
  | "internal-import"
  | "ui-domain-import"
  | "hono-outside-server";

/** 判定対象のソースファイル。 */
export interface SourceFile {
  readonly path: string;
  readonly source: string;
}

/** 1件の違反。 */
export interface BoundaryViolation {
  readonly detail: string;
  readonly path: string;
  readonly rule: BoundaryRule;
}

const HONO_MODULES = ["hono", "@hono/node-server"];

const ENVIRONMENT_MODULES = new Set([
  "svelte",
  "ws",
  "vite",
  "fs",
  "path",
  "http",
  "https",
  "crypto",
  "os",
  "net",
  "tls",
  "child_process",
  "worker_threads",
  "perf_hooks",
]);

const ENVIRONMENT_MODULE_PREFIXES = ["svelte/", "ws/", "vite/", "node:"];

const DOM_GLOBALS =
  /\b(?:document|window|globalThis\.window|HTMLElement|HTMLButtonElement|HTMLInputElement|Document|Window|EventTarget|KeyboardEvent|PointerEvent|AudioContext|AudioNode|WebSocket|localStorage|sessionStorage|navigator|requestAnimationFrame|cancelAnimationFrame|fetch|setTimeout|setInterval|clearTimeout|clearInterval|queueMicrotask)\b/u;

/** グローバル時計。Domain / Application の判定に使う。 */
const WALL_CLOCK_PATTERNS: readonly { pattern: RegExp; label: string }[] = [
  { pattern: /\bDate\s*\.\s*now\s*\(/u, label: "Date.now()" },
  { pattern: /\bnew\s+Date\s*\(/u, label: "new Date()" },
  { pattern: /\bperformance\s*\.\s*now\s*\(/u, label: "performance.now()" },
];

const STATIC_IMPORT =
  /(?:import|export)\s+(?:type\s+)?(?:[^"'`;]*?\s+from\s+)?["'](?<specifier>[^"']+)["']/gu;
const DYNAMIC_IMPORT = /\bimport\s*\(\s*["'](?<specifier>[^"']+)["']\s*\)/gu;
const REQUIRE_CALL = /\brequire\s*\(\s*["'](?<specifier>[^"']+)["']\s*\)/gu;
const INTERNAL_PACKAGE_PATH = /^@morse\/[^/]+\/src(?:\/|$)/u;

function normalizePath(path: string): string {
  return path.replaceAll("\\", "/");
}

/** コメントを落として、説明文の中のAPI名を誤検知しない。 */
function stripComments(source: string): string {
  return source
    .replaceAll(/\/\*[\s\S]*?\*\//gu, " ")
    .replaceAll(/(?<prefix>^|[^:])\/\/[^\n]*/gu, "$<prefix>");
}

function collectSpecifiers(source: string): string[] {
  const specifiers: string[] = [];
  for (const pattern of [STATIC_IMPORT, DYNAMIC_IMPORT, REQUIRE_CALL]) {
    for (const match of source.matchAll(pattern)) {
      const specifier = match.groups?.specifier;
      if (specifier) {
        specifiers.push(specifier);
      }
    }
  }
  return specifiers;
}

function isEnvironmentModule(specifier: string): boolean {
  if (ENVIRONMENT_MODULES.has(specifier)) {
    return true;
  }
  return ENVIRONMENT_MODULE_PREFIXES.some((prefix) =>
    specifier.startsWith(prefix)
  );
}

function isInternalPackagePath(specifier: string): boolean {
  return INTERNAL_PACKAGE_PATH.test(specifier);
}

function isHonoModule(specifier: string): boolean {
  return HONO_MODULES.some(
    (name) => specifier === name || specifier.startsWith(`${name}/`)
  );
}

function isDomainPackage(specifier: string): boolean {
  return (
    specifier === "@morse/domain" || specifier.startsWith("@morse/domain/")
  );
}

/**
 * 依存境界の違反を返す。違反が無ければ空配列。
 */
interface LayerFlags {
  readonly isLogicLayer: boolean;
  readonly isServerApp: boolean;
  readonly isWeb: boolean;
}

function checkImports(
  path: string,
  source: string,
  flags: LayerFlags
): BoundaryViolation[] {
  const violations: BoundaryViolation[] = [];

  for (const specifier of collectSpecifiers(source)) {
    if (!flags.isServerApp && isHonoModule(specifier)) {
      violations.push({
        path,
        rule: "hono-outside-server",
        detail: `Hono は apps/server の adapter 層だけで使えます: ${specifier}`,
      });
    }

    if (isInternalPackagePath(specifier)) {
      violations.push({
        path,
        rule: "internal-import",
        detail: `${specifier} は公開入口（@morse/<package>）ではなく内部パスを指しています`,
      });
    }

    if (flags.isWeb && isDomainPackage(specifier)) {
      violations.push({
        path,
        rule: "ui-domain-import",
        detail: `仮UIは ${specifier} を直接 import せず、GameClient 契約を経由します`,
      });
    }

    if (flags.isLogicLayer && isEnvironmentModule(specifier)) {
      violations.push({
        path,
        rule: "environment-import",
        detail: `${specifier} は論理層から import できません`,
      });
    }
  }

  return violations;
}

function checkGlobals(path: string, source: string): BoundaryViolation[] {
  const violations: BoundaryViolation[] = [];

  for (const { pattern, label } of WALL_CLOCK_PATTERNS) {
    if (pattern.test(source)) {
      violations.push({
        path,
        rule: "wall-clock",
        detail: `${label} は採点・進行の時計に使わず、ClockPort を注入します`,
      });
    }
  }

  if (DOM_GLOBALS.test(source)) {
    violations.push({
      path,
      rule: "dom-global",
      detail: "DOM・ブラウザーAPIは論理層から使えません",
    });
  }

  return violations;
}

/**
 * 依存境界の違反を返す。違反が無ければ空配列。
 */
export function findDependencyBoundaryViolations(
  files: readonly SourceFile[]
): BoundaryViolation[] {
  const violations: BoundaryViolation[] = [];

  for (const file of files) {
    const path = normalizePath(file.path);
    const source = stripComments(file.source);
    const isDomain = path.includes("packages/domain/");
    const isApplication = path.includes("packages/application/");
    const flags: LayerFlags = {
      isLogicLayer: isDomain || isApplication,
      isServerApp: path.includes("apps/server/"),
      isWeb: path.includes("apps/web/"),
    };

    violations.push(...checkImports(path, source, flags));
    if (flags.isLogicLayer) {
      violations.push(...checkGlobals(path, source));
    }
  }

  return violations;
}
