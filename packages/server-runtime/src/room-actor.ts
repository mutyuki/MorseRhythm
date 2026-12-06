import type { PlayerId } from "@morse/domain";

import { createCommandQueue } from "./command-queue.ts";
import type { RoundStanding } from "./eligibility.ts";
import { computeRoundStanding } from "./eligibility.ts";

export type FinishReason = "all_players_disconnected" | "host_disconnected";

export interface FinishRequest {
  readonly reason: FinishReason;
}

export type DisconnectReason = "host_disconnected" | "participant_disconnected";

export interface DisconnectRecord {
  readonly detectedAtMs: number;
  readonly playerId: PlayerId | null;
  readonly reason: DisconnectReason;
}

export interface RoomActorOptions {
  readonly hp?: number;
  readonly now?: () => number;
}

export interface RoundResult {
  readonly damage: number;
  readonly excludedPlayerIds: readonly PlayerId[];
  readonly hpAfter: number;
  readonly includedPlayerIds: readonly PlayerId[];
  readonly scores: RoundStanding["scores"];
}

type Command =
  | {
      readonly kind: "submit";
      readonly playerId: PlayerId;
      readonly score: number;
    }
  | {
      readonly kind: "disconnect";
      readonly atMs: number;
      readonly playerId: PlayerId;
    }
  | { readonly kind: "host_disconnect"; readonly atMs: number }
  | { readonly kind: "resolve" }
  | { readonly kind: "join"; readonly playerId: PlayerId };

export interface RoomActor {
  readonly beginRound: () => void;
  readonly clearFinishRequests: () => void;
  readonly connectPlayer: (playerId: PlayerId) => void;
  readonly diagnostics: () => readonly DisconnectRecord[];
  readonly disconnectHost: () => void;
  readonly disconnectPlayer: (playerId: PlayerId) => void;
  readonly finishRequests: () => readonly FinishRequest[];
  readonly hp: () => number;
  readonly reconnectHost: () => void;
  readonly resolveRound: () => RoundResult | null;
  readonly submit: (playerId: PlayerId, score: number) => void;
}

const MAX_DIAGNOSTICS = 200;

/**
 * 部屋の状態更新を単一処理列へ通す。提出・切断・確定・ホスト切断の
 * 到着順がそのまま結果になる。
 */
export function createRoomActor(options: RoomActorOptions = {}): RoomActor {
  const now = options.now ?? Date.now;
  const queue = createCommandQueue<Command>();
  const connected = new Set<PlayerId>();
  const scores = new Map<PlayerId, number>();
  const diagnostics: DisconnectRecord[] = [];
  const excluded = new Set<PlayerId>();
  const finishes: FinishRequest[] = [];
  let hp = options.hp ?? 1000;
  let hostDisconnected = false;
  let roundResolved = true;

  const pushDiagnostic = (record: DisconnectRecord) => {
    if (diagnostics.length >= MAX_DIAGNOSTICS) {
      diagnostics.splice(0, diagnostics.length - MAX_DIAGNOSTICS + 1);
    }
    diagnostics.push(record);
  };

  const pushFinish = (reason: FinishReason) => {
    if (!finishes.some((request) => request.reason === reason)) {
      finishes.push({ reason });
    }
  };

  const handle = (command: Command): RoundResult | null => {
    switch (command.kind) {
      case "join":
        connected.add(command.playerId);
        return null;
      case "submit":
        if (roundResolved) {
          return null;
        }
        scores.set(command.playerId, command.score);
        return null;
      case "disconnect": {
        connected.delete(command.playerId);
        if (!roundResolved) {
          excluded.add(command.playerId);
        }
        pushDiagnostic({
          detectedAtMs: command.atMs,
          playerId: command.playerId,
          reason: "participant_disconnected",
        });
        if (connected.size === 0) {
          pushFinish("all_players_disconnected");
        }
        return null;
      }
      case "host_disconnect":
        if (hostDisconnected) {
          return null;
        }
        hostDisconnected = true;
        pushDiagnostic({
          detectedAtMs: command.atMs,
          playerId: null,
          reason: "host_disconnected",
        });
        pushFinish("host_disconnected");
        return null;
      case "resolve": {
        if (roundResolved) {
          return null;
        }
        const participants = [...connected].map((playerId) => ({
          connected: true,
          playerId,
          score: scores.get(playerId) ?? null,
        }));
        // 切断者は connected から外れているため、ここでは全員が対象。
        const standing = computeRoundStanding(participants);
        const damage = hostDisconnected ? 0 : standing.damage;
        hp = Math.max(0, hp - damage);
        roundResolved = true;
        scores.clear();
        const excludedPlayerIds = [...excluded];
        excluded.clear();
        return {
          damage,
          excludedPlayerIds,
          hpAfter: hp,
          includedPlayerIds: standing.includedPlayerIds,
          scores: standing.scores,
        };
      }
      default:
        return null;
    }
  };

  const dispatch = (command: Command): RoundResult | null => {
    let result: RoundResult | null = null;
    queue.enqueue(command);
    queue.drain((next) => {
      const handled = handle(next);
      if (handled) {
        result = handled;
      }
    });
    return result;
  };

  return {
    beginRound: () => {
      roundResolved = false;
      excluded.clear();
    },
    clearFinishRequests: () => {
      finishes.length = 0;
    },
    connectPlayer: (playerId) => {
      roundResolved = false;
      dispatch({ kind: "join", playerId });
    },
    diagnostics: () => [...diagnostics],
    disconnectHost: () => {
      dispatch({ atMs: now(), kind: "host_disconnect" });
    },
    disconnectPlayer: (playerId) => {
      dispatch({ atMs: now(), kind: "disconnect", playerId });
    },
    finishRequests: () => [...finishes],
    hp: () => hp,
    reconnectHost: () => {
      hostDisconnected = false;
      for (let index = finishes.length - 1; index >= 0; index -= 1) {
        if (finishes[index]?.reason === "host_disconnected") {
          finishes.splice(index, 1);
        }
      }
    },
    resolveRound: () => dispatch({ kind: "resolve" }),
    submit: (playerId, score) => {
      dispatch({ kind: "submit", playerId, score });
    },
  };
}
