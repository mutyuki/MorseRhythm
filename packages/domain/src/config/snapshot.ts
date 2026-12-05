import type {
  BattleConfig,
  BattleConfigError,
  KnownContentVersions,
} from "./validate-battle-config.ts";
import { validateBattleConfig } from "./validate-battle-config.ts";

/** スナップショットの形式版。破壊的な変更時に上げる。 */
export const BATTLE_CONFIG_SNAPSHOT_VERSION = 1;

/** 戦闘開始時に固定する設定。開始後の変更を受け付けない。 */
export interface BattleConfigSnapshot {
  readonly contentSeed: string;
  readonly hash: string;
  readonly policyIds: readonly string[];
  readonly values: Readonly<BattleConfig>;
  readonly version: typeof BATTLE_CONFIG_SNAPSHOT_VERSION;
}

/** スナップショット作成の結果。 */
export type BattleConfigSnapshotResult =
  | { readonly ok: true; readonly snapshot: BattleConfigSnapshot }
  | { readonly ok: false; readonly errors: readonly BattleConfigError[] };

function canonicalize(value: unknown): string {
  if (value === null) {
    return "null";
  }
  if (Array.isArray(value)) {
    return `[${value.map((entry) => canonicalize(entry)).join(",")}]`;
  }
  if (typeof value === "object" && value !== null) {
    const entries = Object.entries(value as Record<string, unknown>).toSorted(
      ([left], [right]) => (left < right ? -1 : 1)
    );
    return `{${entries
      .map(([key, entry]) => `${JSON.stringify(key)}:${canonicalize(entry)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

const HASH_PRIME = 1_099_511_628_211n;
const HASH_MODULUS = 18_446_744_073_709_551_616n;

/** 決定論的な64bitハッシュ。暗号用途ではなく、同じ設定の同一性確認に使う。 */
function stableHash(text: string): string {
  let hash = 0n;

  for (const character of text) {
    hash =
      (hash * HASH_PRIME + BigInt(character.codePointAt(0) ?? 0)) %
      HASH_MODULUS;
  }

  return `s64:${hash.toString(16).padStart(16, "0")}`;
}

function deepFreeze<T>(value: T): T {
  if (typeof value !== "object" || value === null || Object.isFrozen(value)) {
    return value;
  }
  Object.freeze(value);
  for (const entry of Object.values(value)) {
    deepFreeze(entry);
  }
  return value;
}

function policyIdsOf(config: BattleConfig): readonly string[] {
  return [
    config.assignmentPolicyId,
    config.difficultyPolicyId,
    config.damagePolicyId,
    config.hostDisconnectedPolicyId,
  ];
}

/**
 * 検証済み設定とseedから、不変のスナップショットを作る。
 * seedが無ければ暗黙に生成せず CONFIG_INCOMPLETE を返す。
 */
export function createBattleConfigSnapshot(
  input: unknown,
  known: KnownContentVersions
): BattleConfigSnapshotResult {
  const validation = validateBattleConfig(input, known);
  if (!validation.ok) {
    return { errors: validation.errors, ok: false };
  }

  const { config } = validation;
  if (config.contentSeed === null) {
    return {
      errors: [{ code: "CONFIG_INCOMPLETE", path: "contentSeed" }],
      ok: false,
    };
  }

  const { contentSeed } = config;
  const values = { ...config };
  const policyIds = policyIdsOf(config);
  const hash = stableHash(
    canonicalize({
      contentSeed,
      policyIds,
      values,
      version: BATTLE_CONFIG_SNAPSHOT_VERSION,
    })
  );

  return {
    ok: true,
    snapshot: deepFreeze({
      contentSeed,
      hash,
      policyIds,
      values,
      version: BATTLE_CONFIG_SNAPSHOT_VERSION,
    }),
  };
}
