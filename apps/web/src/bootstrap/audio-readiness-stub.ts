import type { AudioReadinessPort } from "@morse/application";

/**
 * L-07前の音声準備スタブ。実装済みと誤認しないよう既定は未対応。
 */
export function createAudioReadinessStub(isReady = false): AudioReadinessPort {
  return { isReady: () => isReady };
}
