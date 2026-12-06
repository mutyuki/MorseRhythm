export type { Pattern } from "@morse/domain";
export { createPattern } from "@morse/domain";
export type {
  BattleConfig,
  BattleConfigError,
  BattleConfigSnapshot,
  BattleConfigSnapshotResult,
  BattleConfigValidation,
} from "./battle-config.ts";
export {
  createProductBattleConfigSnapshot,
  DEFAULT_BATTLE_CONFIG,
  deriveMaxHp,
  KNOWN_PRODUCT_VERSIONS,
  validateProductBattleConfig,
} from "./battle-config.ts";
export type {
  RandomSource,
  SelectionError,
  SelectionResult,
} from "./content-pool.ts";
export {
  getContentPool,
  selectFromPool,
  selectQuestions,
  WORDS_V1_POOL,
} from "./content-pool.ts";
export type { ProgressiveTier } from "./progressive-selection.ts";
export {
  classifyProgressiveTier,
  selectProgressiveFromPool,
  selectProgressiveQuestions,
} from "./progressive-selection.ts";
export type {
  ContentError,
  ContentErrorCode,
  WordPool,
  WordsContentValidation,
} from "./validate-content.ts";
export { validateWordsContent } from "./validate-content.ts";
export type {
  WordDifficulty,
  WordsFileWord,
} from "./words.ts";
export {
  morseOf,
  WORDS_V1_EXPECTED,
  WORDS_V1_FILE,
  WORDS_V1_PATTERN_TIMING,
} from "./words.ts";
