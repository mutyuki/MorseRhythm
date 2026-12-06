import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const REPO_ROOT = fileURLToPath(new URL("../../", import.meta.url));
const TASKFILE_PATH = join(REPO_ROOT, "Taskfile.yml");
const WORKFLOW_PATH = join(REPO_ROOT, ".github/workflows/ci.yml");
const PACKAGE_JSON_PATH = join(REPO_ROOT, "package.json");

const EXPECTED_TASKS = [
  "install",
  "typecheck",
  "lint",
  "test",
  "test:ref",
  "build",
  "verify",
  "dev",
  "ci",
];
const VERIFY_CHECKS = ["typecheck", "lint", "test", "build"];
const TASK_HEADER = /^ {2}(?<name>[A-Za-z0-9:_-]+):\s*$/u;
const TASK_CMD_LINE = /^ {6}- "?\{\{\.PNPM\}\} (?<cmd>[^"]+)"?\s*$/u;
const CHAINED_TASK_LINE = /^ {6}- task: (?<name>[A-Za-z0-9:_-]+)\s*$/u;
const DEPENDENCIES = /^ {4}deps: \[(?<deps>[^\]]*)\]\s*$/u;
const CACHE_KEY = /^ {4}(?:sources|status):/mu;
const TASK_INVOCATION = /(?:^|[\s;&|])task\s+[a-z]/mu;

interface ParsedTask {
  readonly chained: string[];
  readonly cmds: string[];
  readonly deps: string[];
  readonly name: string;
}

interface ParityInput {
  readonly packageJson: { readonly scripts?: Record<string, string> };
  readonly taskfile: string;
  readonly workflow: string;
}

function parseTaskfile(text: string): ParsedTask[] {
  const tasks: ParsedTask[] = [];
  let current: {
    name: string;
    chained: string[];
    cmds: string[];
    deps: string[];
  } | null = null;

  for (const line of text.split("\n")) {
    const header = TASK_HEADER.exec(line);
    if (header?.groups?.name) {
      current = {
        chained: [],
        cmds: [],
        deps: [],
        name: header.groups.name,
      };
      tasks.push(current);
      continue;
    }
    if (!current) {
      continue;
    }
    const dependency = DEPENDENCIES.exec(line);
    if (dependency?.groups?.deps) {
      current.deps = dependency.groups.deps
        .split(",")
        .map((entry) => entry.trim())
        .filter((entry) => entry !== "");
      continue;
    }
    const chained = CHAINED_TASK_LINE.exec(line);
    if (chained?.groups?.name) {
      current.chained.push(chained.groups.name);
      continue;
    }
    const command = TASK_CMD_LINE.exec(line);
    if (command?.groups?.cmd) {
      current.cmds.push(command.groups.cmd.trim());
    }
  }

  return tasks;
}

function findParityViolations(input: ParityInput): string[] {
  const violations: string[] = [];
  const tasks = parseTaskfile(input.taskfile);
  const names = tasks.map((task) => task.name);
  const scripts = Object.keys(input.packageJson.scripts ?? {});
  const allowedCommands = new Set([...scripts, "install --frozen-lockfile"]);

  if (
    JSON.stringify([...names].sort()) !==
    JSON.stringify([...EXPECTED_TASKS].sort())
  ) {
    violations.push(`task names differ: ${names.join(", ")}`);
  }

  for (const task of tasks) {
    for (const command of task.cmds) {
      if (!allowedCommands.has(command)) {
        violations.push(
          `task ${task.name} calls unknown pnpm command: ${command}`
        );
      }
    }
  }

  const verify = tasks.find((task) => task.name === "verify");
  for (const check of VERIFY_CHECKS) {
    if (!verify?.deps.includes(check)) {
      violations.push(`verify is missing dependency: ${check}`);
    }
  }

  const ci = tasks.find((task) => task.name === "ci");
  if (ci?.chained.join(",") !== "verify,test:ref") {
    violations.push("ci must run verify then test:ref");
  }

  if (CACHE_KEY.test(input.taskfile)) {
    violations.push("sources/status cache is not allowed");
  }
  if (Object.hasOwn(input.packageJson.scripts ?? {}, "ci")) {
    violations.push("package.json must not define a ci script");
  }
  if (TASK_INVOCATION.test(input.workflow)) {
    violations.push("CI workflow must not call task");
  }

  return violations;
}

function readInputs(): ParityInput {
  return {
    packageJson: JSON.parse(
      readFileSync(PACKAGE_JSON_PATH, "utf8")
    ) as ParityInput["packageJson"],
    taskfile: readFileSync(TASKFILE_PATH, "utf8"),
    workflow: readFileSync(WORKFLOW_PATH, "utf8"),
  };
}

describe("Taskfile のパリティ", () => {
  it("実ファイルは9タスク・pnpm 直呼び・キャッシュ無し", () => {
    expect(findParityViolations(readInputs())).toEqual([]);
  });

  it("package.json の script 名変更を検出する", () => {
    const input = readInputs();
    const scripts = Object.fromEntries(
      Object.entries(input.packageJson.scripts ?? {}).filter(
        ([name]) => name !== "test"
      )
    );

    expect(
      findParityViolations({
        ...input,
        packageJson: { scripts },
      })
    ).toContain("task test calls unknown pnpm command: test");
  });

  it("status キャッシュと CI の task 呼び出しを検出する", () => {
    const input = readInputs();
    const taskfile = input.taskfile
      .replaceAll("\r\n", "\n")
      .replace(
        "  typecheck:\n",
        "  typecheck:\n    status:\n      - test -f .cache\n"
      );
    const workflow = input.workflow.replace("pnpm build", "task build");

    const violations = findParityViolations({
      ...input,
      taskfile,
      workflow,
    });

    expect(violations).toEqual(
      expect.arrayContaining([
        "sources/status cache is not allowed",
        "CI workflow must not call task",
      ])
    );
  });
});
