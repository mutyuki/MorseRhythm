import type {
  ActionResult,
  GameView,
  InMemoryGameClient,
  RoomEngine,
} from "@morse/application";
import {
  asRoomId,
  createGameClient,
  createPrototypeCompatibleScoringPolicy,
  createRoomEngine,
} from "@morse/application";
import type { Pattern } from "@morse/content";
import {
  createPattern,
  createProductBattleConfigSnapshot,
  DEFAULT_BATTLE_CONFIG,
  selectQuestions,
} from "@morse/content";

import { createSeededRandom } from "../../../../tests/support/seeded-random.js";

import { createAudioReadinessStub } from "./audio-readiness-stub.js";
import { createInMemoryTransport } from "./in-memory-transport.js";

export const DEBUG_ROOM_CODE = "ROOM1";
const MAX_PARTICIPANTS = 10;
const DEBUG_SEED = "debug-battle-seed";

export interface DebugParticipant {
  readonly client: InMemoryGameClient;
  readonly name: string;
  ready: boolean;
}

export interface DebugBattleStatus {
  readonly audioEnabled: boolean;
  readonly host: GameView;
  readonly participants: readonly {
    readonly joined: boolean;
    readonly name: string;
    readonly pendingNextRound: boolean;
    readonly ready: boolean;
    readonly score: number | null;
    readonly view: GameView;
  }[];
  readonly started: boolean;
}

function buildQuestions(): { pattern: Pattern; questionId: string }[] {
  const snapshot = createProductBattleConfigSnapshot({
    ...DEFAULT_BATTLE_CONFIG,
    contentSeed: DEBUG_SEED,
  });
  if (!snapshot.ok) {
    throw new Error("既定設定を検証できません");
  }
  const random = createSeededRandom(DEBUG_SEED);
  if (!random.ok) {
    throw new Error("seed がありません");
  }
  const selected = selectQuestions(
    "words.v1",
    snapshot.snapshot.values.maxRounds,
    random.random
  );
  if (!selected.ok) {
    throw new Error("出題を選べません");
  }

  return selected.words.map((word) => {
    const pattern = createPattern(word.reading, {
      barUnits: DEFAULT_BATTLE_CONFIG.barUnits,
      bpm: DEFAULT_BATTLE_CONFIG.bpm,
      minimumFrameUnits: DEFAULT_BATTLE_CONFIG.minimumFrameUnits,
    });
    if (!pattern.ok) {
      throw new Error(`譜面を作れません: ${word.id}`);
    }
    return { pattern: pattern.pattern, questionId: word.id };
  });
}

function perfectPlayed(pattern: Pattern, bpm: number) {
  const unit = 60_000 / bpm / 4;
  return pattern.notes.map((note) => ({
    durationMs: note.durationUnits * unit,
    startMs: note.startUnits * unit,
  }));
}

export interface DebugBattleController {
  readonly addParticipant: () => boolean;
  readonly createRoom: () => Promise<ActionResult>;
  readonly dispose: () => void;
  readonly enableAudio: () => Promise<ActionResult>;
  readonly joinAll: () => Promise<void>;
  readonly joinParticipant: (index: number) => Promise<ActionResult>;
  readonly participants: readonly DebugParticipant[];
  readonly readyAll: () => Promise<void>;
  readonly readyParticipant: (index: number) => Promise<ActionResult>;
  readonly runPerfectBattle: (
    participantCount: number,
    rounds: number
  ) => Promise<ActionResult>;
  readonly start: () => Promise<ActionResult>;
  readonly status: () => DebugBattleStatus;
  readonly submitAllPerfect: () => Promise<void>;
  readonly submitEmpty: (index: number) => Promise<ActionResult>;
  readonly submitPerfect: (index: number) => Promise<ActionResult>;
  readonly subscribe: (listener: () => void) => () => void;
}

/** 実GameClient（インメモリ）を仮UIで操作するための開発用コントローラー。 */
export function createDebugBattle(): DebugBattleController {
  const questions = buildQuestions();
  const roomId = asRoomId(DEBUG_ROOM_CODE);
  const engine: RoomEngine = createRoomEngine({
    audio: createAudioReadinessStub(true),
    bpm: DEFAULT_BATTLE_CONFIG.bpm,
    epoch: 1,
    maxHp:
      DEFAULT_BATTLE_CONFIG.scoreMax *
      DEFAULT_BATTLE_CONFIG.perfectRoundsToDefeat,
    maxPlayers: MAX_PARTICIPANTS,
    maxRounds: DEFAULT_BATTLE_CONFIG.maxRounds,
    questions: questions.map((question) => ({
      frameUnits: question.pattern.frameUnits,
      pattern: question.pattern,
      patternId: question.questionId,
      questionId: question.questionId,
      units: question.pattern.units,
    })),
    roomId,
    scoreMax: DEFAULT_BATTLE_CONFIG.scoreMax,
    scoring: createPrototypeCompatibleScoringPolicy(),
    windows: {
      closeWindowMs: DEFAULT_BATTLE_CONFIG.closeWindowMs,
      perfectWindowMs: DEFAULT_BATTLE_CONFIG.perfectWindowMs,
    },
  });

  const host = createGameClient({
    role: "host",
    transport: createInMemoryTransport(engine, "host"),
  });
  const participants: DebugParticipant[] = [];
  const listeners = new Set<() => void>();
  let audioEnabled = false;

  const notify = () => {
    for (const listener of [...listeners]) {
      listener();
    }
  };

  const subscribeAll = () => {
    const stops = [host.subscribe(notify)];
    for (const participant of participants) {
      stops.push(participant.client.subscribe(notify));
    }
    return stops;
  };
  let stops = subscribeAll();

  const addParticipant = (): boolean => {
    if (participants.length >= MAX_PARTICIPANTS) {
      return false;
    }
    const index = participants.length + 1;
    const client = createGameClient({
      role: "participant",
      transport: createInMemoryTransport(engine, `participant-${index}`),
    });
    participants.push({
      client,
      name: `参加者${index}`,
      ready: false,
    });
    stops = [...stops, client.subscribe(notify)];
    notify();
    return true;
  };

  const status = (): DebugBattleStatus => ({
    audioEnabled,
    host: host.getSnapshot(),
    participants: participants.map((participant) => {
      const view = participant.client.getSnapshot();
      const [self] = view.players;
      return {
        joined: view.selfPlayerId !== null,
        name: participant.name,
        pendingNextRound: self?.pendingNextRound ?? false,
        ready: participant.ready,
        score: self?.score ?? null,
        view,
      };
    }),
    started: host.getSnapshot().battleId !== null,
  });

  const joinParticipant = async (index: number) => {
    const participant = participants[index];
    if (!participant) {
      return { error: "INVALID_PHASE", ok: false } as ActionResult;
    }
    const result = await participant.client.actions.joinRoom(DEBUG_ROOM_CODE);
    if (result.ok) {
      notify();
    }
    return result;
  };

  const joinAll = async () => {
    for (const [index, participant] of participants.entries()) {
      if (participant.client.getSnapshot().selfPlayerId === null) {
        // biome-ignore lint/performance/noAwaitInLoops: 参加は順に確定させる
        await joinParticipant(index);
      }
    }
  };

  const readyParticipant = async (index: number) => {
    const participant = participants[index];
    if (!participant) {
      return { error: "INVALID_PHASE", ok: false } as ActionResult;
    }
    const result = await participant.client.actions.ready();
    if (result.ok) {
      participant.ready = true;
      notify();
    }
    return result;
  };

  const readyAll = async () => {
    for (const [index, participant] of participants.entries()) {
      if (!participant.ready) {
        // biome-ignore lint/performance/noAwaitInLoops: readyは順に確定させる
        await readyParticipant(index);
      }
    }
  };

  const submitPlayed = (
    index: number,
    played: ReturnType<typeof perfectPlayed>
  ): Promise<ActionResult> => {
    const participant = participants[index];
    if (!participant) {
      return Promise.resolve({ error: "INVALID_PHASE", ok: false });
    }
    return participant.client.submitAttempt(played);
  };

  const submitPerfect = (index: number): Promise<ActionResult> => {
    const view = participants[index]?.client.getSnapshot();
    const assignment = view?.round?.assignment;
    const question = questions.find(
      (candidate) => candidate.questionId === assignment?.questionId
    );
    if (!question) {
      return Promise.resolve({ error: "CONFIG_INCOMPLETE", ok: false });
    }
    return submitPlayed(
      index,
      perfectPlayed(question.pattern, DEFAULT_BATTLE_CONFIG.bpm)
    );
  };

  const submitEmpty = (index: number): Promise<ActionResult> =>
    submitPlayed(index, []);

  const submitAllPerfect = async () => {
    for (const [index, participant] of participants.entries()) {
      if (participant.client.getSnapshot().round !== null) {
        // biome-ignore lint/performance/noAwaitInLoops: 提出は順に処理し二重確定を避ける
        await submitPerfect(index);
      }
    }
  };

  const runPerfectBattle = async (
    participantCount: number,
    rounds: number
    // biome-ignore lint/complexity/noExcessiveCognitiveComplexity: 模擬セットアップとラウンド進行を1箇所に保つ
  ): Promise<ActionResult> => {
    while (participants.length < participantCount && addParticipant()) {
      // 足りるまで追加する
    }
    if (host.getSnapshot().roomId === null) {
      const created = await host.actions.createRoom();
      if (!created.ok) {
        return created;
      }
    }
    await joinAll();
    await readyAll();
    if (host.getSnapshot().battleId === null) {
      if (!audioEnabled) {
        const audio = await host.actions.enableHostAudio();
        if (!audio.ok) {
          return audio;
        }
        audioEnabled = true;
      }
      const started = await host.actions.startBattle();
      if (!started.ok) {
        return started;
      }
    }
    for (let round = 0; round < rounds; round += 1) {
      if (host.getSnapshot().phase === "ended") {
        break;
      }
      // biome-ignore lint/performance/noAwaitInLoops: ラウンドを順に確定する
      await submitAllPerfect();
    }
    return { ok: true };
  };

  return {
    addParticipant,
    createRoom: async () => {
      const result = await host.actions.createRoom();
      notify();
      return result;
    },
    dispose: () => {
      for (const stop of stops) {
        stop();
      }
      host.dispose();
      for (const participant of participants) {
        participant.client.dispose();
      }
      participants.length = 0;
      stops = [];
    },
    enableAudio: async () => {
      const result = await host.actions.enableHostAudio();
      if (result.ok) {
        audioEnabled = true;
      }
      notify();
      return result;
    },
    joinAll,
    joinParticipant,
    participants,
    readyAll,
    readyParticipant,
    runPerfectBattle,
    start: async () => {
      const result = await host.actions.startBattle();
      notify();
      return result;
    },
    status,
    submitAllPerfect,
    submitEmpty,
    submitPerfect,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
