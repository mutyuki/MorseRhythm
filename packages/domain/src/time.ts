declare const timeBrand: unique symbol;

/** 単位を取り違えないための時刻ブランド型。 */
type BrandedTime<T extends number, Unit extends string> = T & {
  readonly [timeBrand]: Unit;
};

/** 端末の単調時計（ms）。端末間で直接比較しない。 */
export type ClientMonoMs = BrandedTime<number, "ClientMonoMs">;
/** サーバーの単調時計（ms）。部屋と戦闘の時刻表の正本。 */
export type ServerMonoMs = BrandedTime<number, "ServerMonoMs">;
/** AudioContextの音声時刻（秒）。 */
export type AudioSeconds = BrandedTime<number, "AudioSeconds">;
/** 推定した時計オフセット（ms）。 */
export type OffsetMs = BrandedTime<number, "OffsetMs">;

export const asClientMonoMs = (value: number): ClientMonoMs =>
  value as ClientMonoMs;
export const asServerMonoMs = (value: number): ServerMonoMs =>
  value as ServerMonoMs;
export const asAudioSeconds = (value: number): AudioSeconds =>
  value as AudioSeconds;
export const asOffsetMs = (value: number): OffsetMs => value as OffsetMs;
