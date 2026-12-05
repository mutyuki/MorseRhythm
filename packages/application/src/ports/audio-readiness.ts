/**
 * ホスト音声の準備状態。T17のAudioOutputPortが実装する最小境界。
 * L-07前はスタブが「未対応」を返す。
 */
export interface AudioReadinessPort {
  readonly isReady: () => boolean;
}
