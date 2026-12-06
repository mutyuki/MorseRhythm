import type { PlayerId, RoundId } from "@morse/domain";

/** クライアントからサーバーへのメッセージ。実通信（T18）と同じ契約を使う。 */
export type ClientMessage =
  | { readonly requestId: number; readonly type: "create_room" }
  | {
      readonly avatarShape?: "square" | "triangle" | "circle";
      readonly avatarCoreShape?: "square" | "triangle" | "circle";
      readonly displayName?: string;
      readonly requestId: number;
      readonly roomCode: string;
      readonly type: "join_room";
    }
  | { readonly requestId: number; readonly type: "ready" }
  | { readonly requestId: number; readonly type: "start_battle" }
  | { readonly requestId: number; readonly type: "enable_host_audio" }
  | { readonly requestId: number; readonly type: "acknowledge_result" }
  | { readonly requestId: number; readonly type: "leave_room" }
  | {
      readonly attemptId: string;
      readonly epoch: number;
      readonly playerId: PlayerId;
      readonly played: readonly {
        readonly durationMs: number;
        readonly startMs: number;
      }[];
      readonly requestId: number;
      readonly roundId: RoundId;
      readonly type: "submit_attempt";
    };

/** サーバーからクライアントへのメッセージ。 */
export type ServerMessage =
  | {
      readonly requestId: number;
      readonly result:
        | {
            readonly ok: true;
            readonly roomCode?: string;
            readonly roomId?: string;
          }
        | { readonly ok: false; readonly error: string };
      readonly type: "action_result";
    }
  | { readonly snapshot: unknown; readonly type: "snapshot" }
  | { readonly event: unknown; readonly type: "event" };

/** 通信の境界。インメモリと実WebSocketで同じ契約を使う。 */
export interface TransportPort {
  readonly dispose: () => void;
  readonly send: (message: ClientMessage) => void;
  readonly state: () => "connected" | "disconnected";
  readonly subscribe: (
    listener: (message: ServerMessage) => void
  ) => () => void;
}
