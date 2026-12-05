declare const idBrand: unique symbol;

/** 文字列をID種別ごとに区別するブランド型。 */
type BrandedId<T extends string, Id extends string> = T & {
  readonly [idBrand]: Id;
};

/** 部屋ID。 */
export type RoomId = BrandedId<string, "RoomId">;
/** 戦闘ID。 */
export type BattleId = BrandedId<string, "BattleId">;
/** 問題（ラウンド）ID。 */
export type RoundId = BrandedId<string, "RoundId">;
/** 1人の1問分の演奏記録ID。 */
export type AttemptId = BrandedId<string, "AttemptId">;
/** 参加者ごとの割当ID。 */
export type AssignmentId = BrandedId<string, "AssignmentId">;
/** 参加者ID。ホスト画面は参加人数に数えない。 */
export type PlayerId = BrandedId<string, "PlayerId">;

export const asRoomId = (value: string): RoomId => value as RoomId;
export const asBattleId = (value: string): BattleId => value as BattleId;
export const asRoundId = (value: string): RoundId => value as RoundId;
export const asAttemptId = (value: string): AttemptId => value as AttemptId;
export const asAssignmentId = (value: string): AssignmentId =>
  value as AssignmentId;
export const asPlayerId = (value: string): PlayerId => value as PlayerId;
