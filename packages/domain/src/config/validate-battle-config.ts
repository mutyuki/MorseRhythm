import type { AssignmentPolicyId } from "../policies/assignment-policy.ts";
import type { DamagePolicyId } from "../policies/damage-policy.ts";
import type { DifficultyPolicyId } from "../policies/difficulty-policy.ts";
import type { HostDisconnectedPolicyId } from "../policies/host-disconnected-policy.ts";

/** 検証エラーの種類。表示文言は持たず、UIが組み立てる。 */
export type BattleConfigErrorCode = "CONFIG_INCOMPLETE" | "CONFIG_INVALID";

/** 1件の設定エラー。フィールドパスだけを返す。 */
export interface BattleConfigError {
  readonly code: BattleConfigErrorCode;
  readonly path: string;
}

/** 既知のコンテンツ版。設定のIDがここに無ければ CONFIG_INCOMPLETE。 */
export interface KnownContentVersions {
  readonly accompanimentIds: readonly string[];
  readonly contentPoolIds: readonly string[];
}

/**
 * 戦闘設定の検証済みの形。値はすべて明示され、未確定値を持たない。
 * 出題語彙の充足判定はコンテンツ層（T8）の責務。
 */
export interface BattleConfig {
  readonly accompanimentId: string;
  readonly assignmentPolicyId: AssignmentPolicyId;
  readonly barUnits: number;
  readonly bpm: number;
  readonly closeWindowMs: number;
  readonly contentPoolId: string;
  readonly contentSeed: string | null;
  readonly countInBeats: number;
  readonly damagePolicyId: DamagePolicyId;
  readonly difficultyPolicyId: DifficultyPolicyId;
  readonly hostDisconnectedPolicyId: HostDisconnectedPolicyId;
  readonly maxPlayers: number;
  readonly maxRounds: number;
  readonly minimumFrameUnits: number;
  readonly perfectRoundsToDefeat: number;
  readonly perfectWindowMs: number;
  readonly scoreMax: number;
  readonly showRhythmDuringPerform: boolean;
}

/** 検証結果。成功なら検証済み設定、失敗ならコードとフィールドパス。 */
export type BattleConfigValidation =
  | { readonly ok: true; readonly config: BattleConfig }
  | { readonly ok: false; readonly errors: readonly BattleConfigError[] };

/** 敵HP。設定値から導出し、遷移ロジックへ定数を直書きしない。 */
export function deriveMaxHp(config: BattleConfig): number {
  return config.scoreMax * config.perfectRoundsToDefeat;
}

interface NumberField {
  readonly integer: boolean;
  readonly key: keyof BattleConfig;
  readonly max?: number;
  readonly min: number;
}

const NUMBER_FIELDS: readonly NumberField[] = [
  { integer: true, key: "maxPlayers", max: 10, min: 1 },
  { integer: true, key: "maxRounds", min: 1 },
  { integer: false, key: "scoreMax", min: 1 },
  { integer: true, key: "perfectRoundsToDefeat", min: 1 },
  { integer: false, key: "perfectWindowMs", min: 0 },
  { integer: false, key: "closeWindowMs", min: 0 },
  { integer: false, key: "bpm", min: 1 },
  { integer: true, key: "countInBeats", min: 0 },
  { integer: true, key: "minimumFrameUnits", min: 1 },
  { integer: true, key: "barUnits", min: 1 },
];

const POLICY_FIELDS = [
  "assignmentPolicyId",
  "difficultyPolicyId",
  "damagePolicyId",
  "hostDisconnectedPolicyId",
] as const;

const EXTRA_KEYS = [
  "accompanimentId",
  "contentPoolId",
  "contentSeed",
  "showRhythmDuringPerform",
] as const;

const KNOWN_KEYS: ReadonlySet<string> = new Set([
  ...NUMBER_FIELDS.map((field) => field.key),
  ...POLICY_FIELDS,
  ...EXTRA_KEYS,
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNumberInRange(value: unknown, field: NumberField): value is number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return false;
  }
  if (value < field.min) {
    return false;
  }
  if (field.max !== undefined && value > field.max) {
    return false;
  }
  return field.integer !== true || Number.isInteger(value);
}

function collectNumbers(
  input: Record<string, unknown>,
  errors: BattleConfigError[]
): Map<string, number> {
  const numbers = new Map<string, number>();

  for (const field of NUMBER_FIELDS) {
    const value = input[field.key];
    if (value === undefined || value === null) {
      errors.push({ code: "CONFIG_INCOMPLETE", path: field.key });
      continue;
    }
    if (!isNumberInRange(value, field)) {
      errors.push({ code: "CONFIG_INVALID", path: field.key });
      continue;
    }
    numbers.set(field.key, value);
  }

  return numbers;
}

function collectPolicyIds(
  input: Record<string, unknown>,
  errors: BattleConfigError[]
): Map<string, string> {
  const values = new Map<string, string>();

  for (const key of POLICY_FIELDS) {
    const value = input[key];
    if (value === undefined || value === null) {
      errors.push({ code: "CONFIG_INCOMPLETE", path: key });
      continue;
    }
    if (typeof value !== "string" || value.trim() === "") {
      errors.push({ code: "CONFIG_INVALID", path: key });
      continue;
    }
    values.set(key, value);
  }

  return values;
}

function collectVersions(
  input: Record<string, unknown>,
  known: KnownContentVersions,
  errors: BattleConfigError[]
): void {
  const { contentPoolId, accompanimentId } = input;

  if (
    typeof contentPoolId !== "string" ||
    !known.contentPoolIds.includes(contentPoolId)
  ) {
    errors.push({ code: "CONFIG_INCOMPLETE", path: "contentPoolId" });
  }

  if (
    typeof accompanimentId !== "string" ||
    !known.accompanimentIds.includes(accompanimentId)
  ) {
    errors.push({ code: "CONFIG_INCOMPLETE", path: "accompanimentId" });
  }
}

function collectFlags(
  input: Record<string, unknown>,
  errors: BattleConfigError[]
): { showRhythmDuringPerform: boolean | null } {
  const { showRhythmDuringPerform } = input;

  if (showRhythmDuringPerform === undefined) {
    errors.push({ code: "CONFIG_INCOMPLETE", path: "showRhythmDuringPerform" });
    return { showRhythmDuringPerform: null };
  }
  if (typeof showRhythmDuringPerform !== "boolean") {
    errors.push({ code: "CONFIG_INVALID", path: "showRhythmDuringPerform" });
    return { showRhythmDuringPerform: null };
  }
  return { showRhythmDuringPerform };
}

function collectSeed(
  input: Record<string, unknown>,
  errors: BattleConfigError[]
): string | null {
  const { contentSeed } = input;

  if (contentSeed === undefined || contentSeed === null) {
    return null;
  }
  if (typeof contentSeed !== "string" || contentSeed.trim() === "") {
    errors.push({ code: "CONFIG_INVALID", path: "contentSeed" });
    return null;
  }
  return contentSeed;
}

function checkWindowOrder(
  numbers: ReadonlyMap<string, number>,
  errors: BattleConfigError[]
): void {
  const perfect = numbers.get("perfectWindowMs");
  const close = numbers.get("closeWindowMs");

  if (perfect !== undefined && close !== undefined && perfect > close) {
    errors.push({ code: "CONFIG_INVALID", path: "perfectWindowMs" });
  }
}

function checkUnknownKeys(
  input: Record<string, unknown>,
  errors: BattleConfigError[]
): void {
  for (const key of Object.keys(input)) {
    if (!KNOWN_KEYS.has(key)) {
      errors.push({ code: "CONFIG_INVALID", path: key });
    }
  }
}

function buildConfig(
  input: Record<string, unknown>,
  numbers: ReadonlyMap<string, number>,
  policyIds: ReadonlyMap<string, string>,
  flags: { showRhythmDuringPerform: boolean | null },
  contentSeed: string | null
): BattleConfig {
  return {
    accompanimentId: input.accompanimentId as string,
    assignmentPolicyId: policyIds.get(
      "assignmentPolicyId"
    ) as AssignmentPolicyId,
    barUnits: numbers.get("barUnits") as number,
    bpm: numbers.get("bpm") as number,
    closeWindowMs: numbers.get("closeWindowMs") as number,
    contentPoolId: input.contentPoolId as string,
    contentSeed,
    countInBeats: numbers.get("countInBeats") as number,
    damagePolicyId: policyIds.get("damagePolicyId") as DamagePolicyId,
    difficultyPolicyId: policyIds.get(
      "difficultyPolicyId"
    ) as DifficultyPolicyId,
    hostDisconnectedPolicyId: policyIds.get(
      "hostDisconnectedPolicyId"
    ) as HostDisconnectedPolicyId,
    maxPlayers: numbers.get("maxPlayers") as number,
    maxRounds: numbers.get("maxRounds") as number,
    minimumFrameUnits: numbers.get("minimumFrameUnits") as number,
    perfectRoundsToDefeat: numbers.get("perfectRoundsToDefeat") as number,
    perfectWindowMs: numbers.get("perfectWindowMs") as number,
    scoreMax: numbers.get("scoreMax") as number,
    showRhythmDuringPerform: flags.showRhythmDuringPerform as boolean,
  };
}

/**
 * 設定を検証する。欠損と未知の版は CONFIG_INCOMPLETE、型・範囲・矛盾は
 * CONFIG_INVALID を返す。エラーには値を含めない。
 */
export function validateBattleConfig(
  input: unknown,
  known: KnownContentVersions
): BattleConfigValidation {
  if (!isRecord(input)) {
    return {
      errors: [{ code: "CONFIG_INVALID", path: "$" }],
      ok: false,
    };
  }

  const errors: BattleConfigError[] = [];
  checkUnknownKeys(input, errors);

  const numbers = collectNumbers(input, errors);
  const policyIds = collectPolicyIds(input, errors);
  collectVersions(input, known, errors);
  const flags = collectFlags(input, errors);
  const contentSeed = collectSeed(input, errors);
  checkWindowOrder(numbers, errors);

  if (errors.length > 0) {
    return { errors, ok: false };
  }

  return {
    config: buildConfig(input, numbers, policyIds, flags, contentSeed),
    ok: true,
  };
}
