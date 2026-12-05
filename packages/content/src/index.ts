export type { Pattern } from "@morse/domain";
export { createPattern } from "@morse/domain";
export type {
  BattleConfig,
  BattleConfigError,
  BattleConfigSnapshot,
  BattleConfigSnapshotResult,
  BattleConfigValidation,
} from "./battle-config.js";
export {
  createProductBattleConfigSnapshot,
  DEFAULT_BATTLE_CONFIG,
  deriveMaxHp,
  KNOWN_PRODUCT_VERSIONS,
  validateProductBattleConfig,
} from "./battle-config.js";
export type {
  RandomSource,
  SelectionError,
  SelectionResult,
} from "./content-pool.js";
export {
  getContentPool,
  selectFromPool,
  selectQuestions,
  WORDS_V1_POOL,
} from "./content-pool.js";
export type {
  ContentError,
  ContentErrorCode,
  WordPool,
  WordsContentValidation,
} from "./validate-content.js";
export { validateWordsContent } from "./validate-content.js";
export type {
  WordDifficulty,
  WordsFileWord,
} from "./words.js";
export {
  morseOf,
  WORDS_V1_EXPECTED,
  WORDS_V1_FILE,
  WORDS_V1_PATTERN_TIMING,
} from "./words.js";
