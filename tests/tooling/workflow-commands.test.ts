import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const REPO_ROOT = fileURLToPath(new URL("../../", import.meta.url));
const WORKFLOW_PATH = join(REPO_ROOT, ".github/workflows/ci.yml");
const NODE_VERSION_PATH = join(REPO_ROOT, ".node-version");
const PACKAGE_JSON_PATH = join(REPO_ROOT, "package.json");

const EXPECTED_NODE_VERSION = "26.13.1";
const EXPECTED_PACKAGE_MANAGER = "pnpm@10.34.9";
const SECRET_EXPRESSION = ["$", "{{ secrets.TOKEN }}"].join("");
const ALLOWED_RUNS = new Set([
  "pnpm install --frozen-lockfile",
  "pnpm typecheck",
  "pnpm lint",
  "pnpm test",
  "pnpm build",
  "pnpm test:ref",
]);

const RUN_LINE = /^\s*-\s+run:\s*(?<command>.+)$/gmu;
const PULL_REQUEST = /\bpull_request:/u;
const PUSH_MAIN = /push:\s*\n\s+branches:\s*\[main\]/u;
const WORKFLOW_DISPATCH = /\bworkflow_dispatch:/u;
const READ_PERMISSIONS = /permissions:\s*\n\s+contents:\s*read\s*$/mu;
const CONCURRENCY_GROUP = /group:\s*ci-\$\{\{\s*github\.ref\s*\}\}/u;
const CANCEL_IN_PROGRESS = /cancel-in-progress:\s*true/u;
const TIMEOUT = /timeout-minutes:\s*15/u;
const TASK_COMMAND = /\btask\b/u;
const SECRETS = /secrets\./u;
const NODE_VERSION_FILE = /node-version-file:\s*\.node-version/u;
const DIRECT_NODE_VERSION = /^\s+node-version:\s/mu;
const PNPM_SETUP = /pnpm\/action-setup@/u;
const PNPM_SETUP_VERSION =
  /pnpm\/action-setup@[^\n]*\n(?:.|\n)*?^\s+with:\s*\n\s+version:/mu;
const PNPM_CACHE = /cache:\s*pnpm/u;
const ENGINE_LOWER_BOUND = /^>=/u;

interface DriftInput {
  readonly nodeVersion: string;
  readonly packageJson: {
    readonly packageManager?: string;
    readonly engines?: { readonly node?: string };
  };
  readonly workflow: string;
}

function runCommands(workflow: string): string[] {
  return [...workflow.matchAll(RUN_LINE)]
    .map((match) => match.groups?.command?.trim() ?? "")
    .filter((command) => command !== "");
}

function findDrift(input: DriftInput): string[] {
  const violations: string[] = [];
  const { workflow } = input;

  if (!PULL_REQUEST.test(workflow)) {
    violations.push("pull_request trigger is missing");
  }
  for (const type of ["opened", "synchronize", "reopened"]) {
    if (!workflow.includes(type)) {
      violations.push(`pull_request type ${type} is missing`);
    }
  }
  if (!PUSH_MAIN.test(workflow)) {
    violations.push("push to main is missing");
  }
  if (!WORKFLOW_DISPATCH.test(workflow)) {
    violations.push("workflow_dispatch trigger is missing");
  }
  if (!READ_PERMISSIONS.test(workflow)) {
    violations.push("permissions contents: read is missing");
  }
  if (!CONCURRENCY_GROUP.test(workflow)) {
    violations.push("concurrency group is missing");
  }
  if (!CANCEL_IN_PROGRESS.test(workflow)) {
    violations.push("cancel-in-progress is missing");
  }
  if (!TIMEOUT.test(workflow)) {
    violations.push("timeout-minutes 15 is missing");
  }
  for (const job of ["verify", "reference"]) {
    if (!new RegExp(`^  ${job}:`, "mu").test(workflow)) {
      violations.push(`job ${job} is missing`);
    }
  }

  const commands = runCommands(workflow);
  for (const command of commands) {
    if (!ALLOWED_RUNS.has(command)) {
      violations.push(`unexpected run command: ${command}`);
    }
    if (TASK_COMMAND.test(command)) {
      violations.push(`task command is not allowed: ${command}`);
    }
  }
  for (const required of [
    "pnpm install --frozen-lockfile",
    "pnpm typecheck",
    "pnpm lint",
    "pnpm test",
    "pnpm build",
    "pnpm test:ref",
  ]) {
    if (!commands.includes(required)) {
      violations.push(`missing run command: ${required}`);
    }
  }

  if (SECRETS.test(workflow)) {
    violations.push("secrets must not be referenced");
  }
  if (!NODE_VERSION_FILE.test(workflow)) {
    violations.push("setup-node must use .node-version");
  }
  if (DIRECT_NODE_VERSION.test(workflow)) {
    violations.push("setup-node must not pin node-version directly");
  }
  if (!PNPM_SETUP.test(workflow)) {
    violations.push("pnpm/action-setup is missing");
  }
  if (PNPM_SETUP_VERSION.test(workflow)) {
    violations.push("pnpm/action-setup must not pin a version");
  }
  if (!PNPM_CACHE.test(workflow)) {
    violations.push("pnpm cache is missing");
  }
  if (!workflow.includes("references/prototype/pnpm-lock.yaml")) {
    violations.push("reference cache key must use the prototype lockfile");
  }

  if (input.nodeVersion !== EXPECTED_NODE_VERSION) {
    violations.push(`.node-version must be ${EXPECTED_NODE_VERSION}`);
  }
  if (input.packageJson.packageManager !== EXPECTED_PACKAGE_MANAGER) {
    violations.push(`packageManager must be ${EXPECTED_PACKAGE_MANAGER}`);
  }
  const engineFloor = input.packageJson.engines?.node ?? "";
  if (!ENGINE_LOWER_BOUND.test(engineFloor)) {
    violations.push("engines.node must keep a lower bound");
  }

  return violations;
}

function readInputs(): DriftInput {
  return {
    nodeVersion: readFileSync(NODE_VERSION_PATH, "utf8").trim(),
    packageJson: JSON.parse(
      readFileSync(PACKAGE_JSON_PATH, "utf8")
    ) as DriftInput["packageJson"],
    workflow: readFileSync(WORKFLOW_PATH, "utf8"),
  };
}

describe("CI workflow のドリフト防止", () => {
  it("実ファイルは許可されたコマンド・版・トリガ・権限だけを使う", () => {
    expect(findDrift(readInputs())).toEqual([]);
  });

  it("許可外の run（task 呼び出し）を検出する", () => {
    const input = readInputs();
    const mutated = {
      ...input,
      workflow: input.workflow.replace("pnpm build", "task build"),
    };

    expect(findDrift(mutated)).toEqual(
      expect.arrayContaining([
        "unexpected run command: task build",
        "task command is not allowed: task build",
        "missing run command: pnpm build",
      ])
    );
  });

  it("node 版・packageManager の片側だけの変更を検出する", () => {
    const input = readInputs();

    expect(findDrift({ ...input, nodeVersion: "24.0.0" })).toContain(
      `.node-version must be ${EXPECTED_NODE_VERSION}`
    );
    expect(
      findDrift({
        ...input,
        packageJson: { ...input.packageJson, packageManager: "pnpm@10.0.0" },
      })
    ).toContain(`packageManager must be ${EXPECTED_PACKAGE_MANAGER}`);
  });

  it("workflow の版直書き・secrets・権限欠落を検出する", () => {
    const input = readInputs();
    const mutated = {
      ...input,
      workflow: input.workflow
        .replaceAll("\r\n", "\n")
        .replaceAll("node-version-file: .node-version", "node-version: 26.13.1")
        .replace("permissions:\n  contents: read", "permissions: write-all")
        .replace("pnpm build", `pnpm build ${SECRET_EXPRESSION}`),
    };

    expect(findDrift(mutated)).toEqual(
      expect.arrayContaining([
        "setup-node must use .node-version",
        "setup-node must not pin node-version directly",
        "permissions contents: read is missing",
        "secrets must not be referenced",
      ])
    );
  });
});
