/** 実行時検証の安定エラーコード。表示文言はUIが組み立てる。 */
export const PROTOCOL_ERROR_CODES = [
  "INVALID_MESSAGE",
  "INVALID_TIME",
  "INVALID_SEQUENCE",
  "INVALID_ID",
  "INVALID_ACCOMPANIMENT",
  "MESSAGE_TOO_LARGE",
  "TOO_MANY_INPUTS",
  "UNKNOWN_MESSAGE_TYPE",
  "INVALID_NAME",
  "INVALID_AVATAR",
  "ROOM_NOT_FOUND",
] as const;

export type ProtocolErrorCode = (typeof PROTOCOL_ERROR_CODES)[number];

/** 1件の検証エラー。 */
export interface ProtocolError {
  readonly code: ProtocolErrorCode;
  readonly path: string;
}

/** 検証結果。 */
export type ValidationResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly errors: readonly ProtocolError[] };
