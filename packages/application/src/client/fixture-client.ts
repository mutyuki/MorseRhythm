import type {
  Pattern,
  PlayedNote,
  PlayerId,
  RoomId,
  RoundId,
  ScoringPolicy,
  ScoringResult,
  ScoringWindows,
  ServerMonoMs,
} from "@morse/domain";
import { asPlayerId, asRoomId, asServerMonoMs } from "@morse/domain";

import type { ClockPort } from "../ports/clock.ts";
import { asMonotonicMs } from "../ports/clock.ts";
import type {
  ActionAvailability,
  ActionResult,
  BattlePhase,
  ConnectionState,
  GameActions,
  GameClient,
  GameView,
} from "./contracts.ts";

/**
 * fixture クライアントの生成オプション。
 *
 * 時計は ClockPort として注入する。Application 層はタイマー API を
 * 持たないため、実時計・偽時計のどちらでも差し替えられる。
 * dispose で購読を解除し、保留中の期限を残さない。
 */
export interface FixtureScoringCase {
  readonly bpm: number;
  readonly pattern: Pattern;
  readonly windows: ScoringWindows;
}

/** テスト演奏を採点するための注入設定。 */
export interface FixtureScoringOptions {
  readonly case: FixtureScoringCase;
  readonly policy: ScoringPolicy;
}

export interface FixtureClientOptions {
  readonly clock?: ClockPort;
  readonly scoring?: FixtureScoringOptions;
  readonly tickIntervalMs?: number;
}

/** fixture用のGameClient。採点のテスト提出だけを追加する。 */
export interface FixtureClient extends GameClient {
  readonly submitTestPerformance: (
    played: readonly PlayedNote[]
  ) => ScoringResult;
}

const FIXTURE_PLAYER_ID: PlayerId = asPlayerId("fixture-player");
const FIXTURE_ROOM_ID: RoomId = asRoomId("fixture-room");
const FIXTURE_ROUND_ID: RoundId | null = null;
const FIXTURE_MAX_HP = 1000;
const DEFAULT_TICK_INTERVAL_MS = 1000;

const OK: ActionResult = { ok: true };
const DISPOSED: ActionResult = { ok: false, error: "DISPOSED" };
const INVALID_PHASE: ActionResult = { ok: false, error: "INVALID_PHASE" };

interface FixtureState {
  connection: ConnectionState;
  phase: BattlePhase;
  revision: number;
  roomCode: string | null;
  roomId: RoomId | null;
  serverNowMs: number;
}

function availabilityOf(state: FixtureState): ActionAvailability {
  const hasRoom = state.roomId !== null;
  return {
    acknowledgeResult: false,
    cancelInput: false,
    createRoom: !hasRoom,
    enableHostAudio: hasRoom,
    joinRoom: false,
    leaveRoom: hasRoom,
    press: false,
    ready: false,
    release: false,
    startBattle: false,
    submitAttempt: false,
  };
}

function viewOf(state: FixtureState): GameView {
  const now: ServerMonoMs = asServerMonoMs(state.serverNowMs);

  return {
    availability: availabilityOf(state),
    availabilityReasons: {},
    battleId: null,
    boss: {
      bossId: "fixture-boss",
      hp: FIXTURE_MAX_HP,
      lastDamage: null,
      maxHp: FIXTURE_MAX_HP,
    },
    connection: state.connection,
    diagnostics: {
      adapterErrors: [],
      clockOffsetMs: null,
      excludedReasons: [],
      receivedCount: 0,
      rttMs: null,
      submitDeadlineServerMonoMs: null,
    },
    epoch: 0,
    input: {
      isAccepted: false,
      isHeld: false,
      recordedNoteCount: 0,
    },
    isTestFixture: true,
    outcome: null,
    phase: state.phase,
    players: [],
    revision: state.revision,
    role: "host",
    round: null,
    roundId: FIXTURE_ROUND_ID,
    roomCode: state.roomCode,
    roomId: state.roomId,
    selfPlayerId: FIXTURE_PLAYER_ID,
    timing: {
      audioReadiness: "unknown",
      nowServerMonoMs: now,
      phaseEndsAtServerMonoMs: now,
      phaseStartsAtServerMonoMs: now,
      syncQuality: "unknown",
    },
  };
}

/**
 * テスト・開発専用の GameClient 実装。
 *
 * 実サーバーが無い段階で仮UIを動かすためのもので、製品経路へ既定値として
 * 混ぜない。状態はすべて `isTestFixture: true` の読み取りモデルとして返す。
 */
export function createFixtureClient(
  options: FixtureClientOptions = {}
): FixtureClient {
  const state: FixtureState = {
    connection: "offline",
    phase: "lobby",
    revision: 0,
    roomCode: null,
    roomId: null,
    serverNowMs: 0,
  };

  const listeners: Array<(view: Readonly<GameView>) => void> = [];

  let disposed = false;
  let cancelTick: (() => void) | null = null;

  const emit = () => {
    if (disposed) {
      return;
    }
    const snapshot = viewOf(state);
    for (const listener of [...listeners]) {
      listener(snapshot);
    }
  };

  const reject = (error: ActionResult): Promise<ActionResult> =>
    Promise.resolve(error);

  const ensureOpen = (): ActionResult | null => (disposed ? DISPOSED : null);

  const actions: GameActions = {
    acknowledgeResult: () => {
      const closed = ensureOpen();
      return reject(closed ?? INVALID_PHASE);
    },
    cancelInput: () => {
      // fixture では入力を受け付けない。
    },
    createRoom: () => {
      const closed = ensureOpen();
      if (closed) {
        return reject(closed);
      }
      if (state.roomId !== null) {
        return reject(INVALID_PHASE);
      }
      state.roomId = FIXTURE_ROOM_ID;
      state.connection = "online";
      state.revision += 1;
      emit();
      return Promise.resolve(OK);
    },
    enableHostAudio: () => {
      const closed = ensureOpen();
      if (closed) {
        return reject(closed);
      }
      if (state.roomId === null) {
        return reject(INVALID_PHASE);
      }
      // fixture に音声は無い。実装は L-07。
      return reject({ ok: false, error: "AUDIO_UNAVAILABLE" });
    },
    joinRoom: () => {
      const closed = ensureOpen();
      return reject(closed ?? INVALID_PHASE);
    },
    leaveRoom: () => {
      const closed = ensureOpen();
      if (closed) {
        return reject(closed);
      }
      if (state.roomId === null) {
        return reject(INVALID_PHASE);
      }
      state.roomId = null;
      state.connection = "offline";
      state.phase = "lobby";
      state.revision += 1;
      emit();
      return Promise.resolve(OK);
    },
    press: () => {
      // fixture では入力を受け付けない。
    },
    submitAttempt: () => reject(INVALID_PHASE),
    ready: () => {
      const closed = ensureOpen();
      return reject(closed ?? INVALID_PHASE);
    },
    release: () => {
      // fixture では入力を受け付けない。
    },
    startBattle: () => {
      const closed = ensureOpen();
      if (closed) {
        return reject(closed);
      }
      if (state.roomId === null) {
        return reject(INVALID_PHASE);
      }
      return reject({ ok: false, error: "NOT_ENOUGH_PLAYERS" });
    },
  };

  if (options.clock) {
    const { clock } = options;
    const tickIntervalMs = options.tickIntervalMs ?? DEFAULT_TICK_INTERVAL_MS;
    state.serverNowMs = clock.now();

    const scheduleTick = () => {
      cancelTick = clock.schedule(
        asMonotonicMs(clock.now() + tickIntervalMs),
        () => {
          if (disposed) {
            return;
          }
          state.serverNowMs = clock.now();
          state.revision += 1;
          emit();
          scheduleTick();
        }
      );
    };
    scheduleTick();
  }

  return {
    actions,
    dispose: () => {
      if (disposed) {
        return;
      }
      disposed = true;
      listeners.length = 0;
      if (cancelTick) {
        cancelTick();
        cancelTick = null;
      }
    },
    getSnapshot: () => viewOf(state),
    subscribe: (listener) => {
      if (disposed) {
        return () => {
          // dispose 済みの購読は何もしない。
        };
      }
      listeners.push(listener);
      return () => {
        const index = listeners.indexOf(listener);
        if (index === -1) {
          return;
        }
        listeners.splice(index, 1);
      };
    },
    subscribeEffects: () => {
      // fixture は表示用イベントを発行しない。
      return () => {
        // 解除は何もしない。
      };
    },
    submitTestPerformance: (played) => {
      if (disposed || !options.scoring) {
        return { error: "CONFIG_INVALID", ok: false };
      }
      return options.scoring.policy.score({
        pattern: options.scoring.case.pattern,
        played,
        timing: {
          bpm: options.scoring.case.bpm,
          windows: options.scoring.case.windows,
        },
      });
    },
  };
}
