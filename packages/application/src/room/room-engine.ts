import type {
  AssignmentPolicy,
  DifficultyPolicy,
  Pattern,
  PlayerId,
  RoomId,
  RoundId,
  ScoreBreakdown,
  ScoringPolicy,
  ScoringWindows,
} from "@morse/domain";
import {
  asBattleId,
  asPlayerId,
  asRoundId,
  asServerMonoMs,
  calculateComboSyncRound,
  createFixedDifficultyPolicy,
  createSharedAssignmentPolicy,
} from "@morse/domain";

import type {
  AvatarShape,
  BattlePhase,
  BattleRank,
  BattleSummaryView,
  GameView,
  PlayerView,
  SubmissionState,
} from "../client/contracts.ts";
import type { AudioReadinessPort } from "../ports/audio-readiness.ts";
import type {
  ClientMessage,
  ServerMessage,
  TransportPort,
} from "../ports/transport.ts";
import { createAccompanimentPlan } from "./accompaniment-plan.ts";
import type { Assignment } from "./assign.ts";
import { assignRound } from "./assign.ts";
import type { BattleState } from "./battle-state.ts";
import { createBattleState } from "./battle-state.ts";
import type { BattleCommand, BattleEndCommandReason } from "./commands.ts";
import { applyCommand } from "./reducer.ts";
import { checkStartConditions } from "./start-conditions.ts";

export interface RoomQuestion {
  readonly difficulty?: "easy" | "normal";
  readonly displayReading?: string;
  readonly displayText?: string;
  readonly frameUnits: number;
  readonly pattern: Pattern;
  readonly patternId: string;
  readonly questionId: string;
  readonly units: number;
}

export interface RoomEngineOptions {
  readonly assignmentPolicyId?: string;
  readonly audio: AudioReadinessPort;
  readonly bpm: number;
  readonly collectGraceMs?: number;
  readonly difficultyPolicyId?: string;
  readonly epoch: number;
  readonly maxHp: number;
  readonly maxPlayers: number;
  readonly maxRounds: number;
  readonly now?: () => number;
  readonly questions: readonly RoomQuestion[];
  readonly roomCode?: string;
  readonly roomId: RoomId;
  /** 実通信の先行予約猶予。0は偽時計・インメモリ実行用。 */
  readonly scheduleLeadMs?: number;
  readonly scoreMax: number;
  readonly scoring: ScoringPolicy;
  readonly selectQuestions?: () => readonly RoomQuestion[];
  /** combo-sync.v1（コンボ・シンクロ・放置ガード）ダメージ計算を有効化する。 */
  readonly useComboSyncDamage?: boolean;
  readonly windows: ScoringWindows;
}

export interface RoomEnginePlayerSummary {
  readonly avatarCoreShape: AvatarShape;
  readonly avatarShape: AvatarShape;
  readonly connected: boolean;
  readonly displayName: string | null;
  readonly pendingNextRound: boolean;
  readonly playerId: PlayerId;
  readonly ready: boolean;
  readonly score: number | null;
  readonly totalScore: number;
}

export interface RoomEngineSummary {
  readonly audioEnabled: boolean;
  readonly battleId: string | null;
  readonly bossHp: number;
  readonly maxHp: number;
  readonly phase: BattlePhase;
  readonly players: readonly RoomEnginePlayerSummary[];
  readonly roomCode: string | null;
  readonly roomId: RoomId;
  readonly roundId: string | null;
}

export interface RoomEngine {
  readonly abortBattle: () => boolean;
  readonly advance: (nowServerMonoMs: number) => void;
  readonly clearRoom: () => number;
  readonly connect: (sessionId: string) => TransportPort;
  readonly endBattle: (reason: BattleEndCommandReason) => boolean;
  readonly getStateSummary: () => RoomEngineSummary;
  readonly kickPlayer: (playerId: PlayerId) => boolean;
  readonly returnToLobby: () => void;
}

interface Session {
  connected: boolean;
  readonly listeners: Set<(message: ServerMessage) => void>;
  playerId: PlayerId | null;
  ready: boolean;
  role: "host" | "participant" | null;
  readonly sessionId: string;
}

interface Participant {
  avatarCoreShape: AvatarShape;
  avatarShape: AvatarShape;
  displayName: string | null;
  pendingNextRound: boolean;
  readonly playerId: PlayerId;
  ready: boolean;
  score: number | null;
  readonly session: Session;
  totalScore: number;
}

interface RoundSchedule {
  readonly collectEndsAtMs: number;
  readonly countInEndsAtMs: number;
  readonly exampleEndsAtMs: number;
  readonly performEndsAtMs: number;
  readonly startsAtMs: number;
}

interface EngineState {
  assignments: ReadonlyMap<PlayerId, Assignment>;
  battle: BattleState | null;
  comboStreak: number;
  eligible: readonly PlayerId[];
  lastInputCounts: Map<PlayerId, number>;
  lastScores: ReadonlyMap<PlayerId, number>;
  maxComboStreak: number;
  perfectNotes: number;
  revision: number;
  roundIndex: number;
  schedule: RoundSchedule | null;
  started: boolean;
  submissions: Map<PlayerId, ScoreBreakdown>;
  totalNotes: number;
}

interface RoundComboMeta {
  readonly comboStreak: number;
  readonly damageMultiplier: number;
  readonly syncBonus: boolean;
}

const EMPTY_ACCOMPANIMENT = {
  bars: 0,
  beats: [],
  startsAtServerMonoMs: asServerMonoMs(0),
  timeSignature: { beatsPerBar: 4, beatUnit: 4 },
} as const;

function outcomeOf(
  battle: BattleState | null
): "won" | "lost" | "ended" | null {
  if (battle?.phase !== "ended") {
    return null;
  }
  if (battle.progress.outcome === "won") {
    return "won";
  }
  if (battle.progress.outcome === "lost") {
    return "lost";
  }
  return "ended";
}

function rankOf(
  outcome: "won" | "lost" | "ended" | null,
  teamPerfectRate: number
): BattleRank {
  if (outcome === "won") {
    if (teamPerfectRate >= 85) {
      return "S";
    }
    if (teamPerfectRate >= 65) {
      return "A";
    }
    if (teamPerfectRate >= 45) {
      return "B";
    }
    return "C";
  }
  return teamPerfectRate >= 70 ? "B" : "C";
}

function emptyView(
  role: "host" | "participant",
  roomId: RoomId,
  roomCode: string | null
): GameView {
  return {
    availability: {
      acknowledgeResult: false,
      cancelInput: false,
      createRoom: false,
      enableHostAudio: false,
      joinRoom: false,
      leaveRoom: false,
      press: false,
      ready: false,
      release: false,
      startBattle: false,
      submitAttempt: false,
    },
    availabilityReasons: {},
    battleId: null,
    boss: { bossId: "boss", hp: 0, lastDamage: null, maxHp: 0 },
    connection: "offline",
    diagnostics: {
      adapterErrors: [],
      clockOffsetMs: null,
      excludedReasons: [],
      receivedCount: 0,
      rttMs: null,
      submitDeadlineServerMonoMs: null,
    },
    epoch: 0,
    input: { isAccepted: false, isHeld: false, recordedNoteCount: 0 },
    isTestFixture: false,
    outcome: null,
    phase: "lobby",
    players: [],
    revision: 0,
    role,
    round: null,
    roundId: null,
    roomCode,
    roomId,
    selfPlayerId: null,
    timing: {
      audioReadiness: "unknown",
      nowServerMonoMs: asServerMonoMs(0),
      phaseEndsAtServerMonoMs: asServerMonoMs(0),
      phaseStartsAtServerMonoMs: asServerMonoMs(0),
      syncQuality: "unknown",
    },
  };
}

/**
 * インメモリの部屋エンジン。メッセージ契約は実通信（T18）と同じ形。
 * 開発・テスト用で、永続化や複数サーバー同期は持たない。
 */
export function createRoomEngine(options: RoomEngineOptions): RoomEngine {
  const sessions = new Map<string, Session>();
  const participants = new Map<PlayerId, Participant>();
  let playerCounter = 0;
  const policies: AssignmentPolicy[] = [createSharedAssignmentPolicy()];
  const difficulties: DifficultyPolicy[] = [createFixedDifficultyPolicy()];
  const assignmentPolicyId =
    options.assignmentPolicyId ?? createSharedAssignmentPolicy().id;
  const difficultyPolicyId =
    options.difficultyPolicyId ?? createFixedDifficultyPolicy().id;

  let activeQuestions: readonly RoomQuestion[] = options.questions;
  let audioEnabled = false;
  let state: EngineState = {
    assignments: new Map(),
    battle: null,
    comboStreak: 0,
    eligible: [],
    lastScores: new Map(),
    maxComboStreak: 0,
    perfectNotes: 0,
    revision: 0,
    roundIndex: 0,
    schedule: null,
    started: false,
    submissions: new Map(),
    lastInputCounts: new Map(),
    totalNotes: 0,
  };

  const send = (session: Session, message: ServerMessage) => {
    for (const listener of [...session.listeners]) {
      listener(message);
    }
  };

  const connectedParticipants = () =>
    [...participants.values()].filter(
      (participant) => participant.session.connected
    );

  const pruneDisconnectedParticipants = () => {
    for (const [id, participant] of participants) {
      if (!participant.session.connected) {
        participants.delete(id);
      }
    }
  };

  const submissionStateOf = (playerId: PlayerId): SubmissionState => {
    const phase = state.battle?.phase ?? "lobby";
    if (!state.started || phase === "lobby" || phase === "ended") {
      return "idle";
    }
    if (!state.eligible.includes(playerId)) {
      return "excluded";
    }
    if (state.submissions.has(playerId)) {
      return "submitted";
    }
    if (phase === "perform" || phase === "collect") {
      return "recording";
    }
    return "idle";
  };

  const playerViews = (selfOnly: PlayerId | null): PlayerView[] => {
    const visible = selfOnly
      ? [...participants.values()].filter(
          (participant) => participant.playerId === selfOnly
        )
      : [...participants.values()].sort(
          (left, right) =>
            Number(right.session.connected) - Number(left.session.connected)
        );
    return visible.map((participant) => ({
      avatarShape: participant.avatarShape,
      avatarCoreShape: participant.avatarCoreShape,
      connection: participant.session.connected ? "online" : "offline",
      eligibleFromRound: null,
      includedInRound:
        !state.started || state.eligible.includes(participant.playerId),
      pendingNextRound: participant.pendingNextRound,
      displayName: participant.displayName,
      playerId: participant.playerId,
      score: participant.score,
      submission: submissionStateOf(participant.playerId),
      totalScore: participant.totalScore,
    }));
  };

  const lastDamageOf = (): number | null => {
    const damage = state.battle?.lastResolution?.damage;
    if (!damage) {
      return null;
    }
    return Number((damage.numerator / damage.denominator).toFixed(1));
  };

  const displayBossHpOf = (): number => {
    const hp = state.battle ? state.battle.progress.hp : null;
    if (!hp) {
      return options.maxHp;
    }
    return hp.current.numerator > 0
      ? Math.max(1, Math.ceil(hp.current.numerator / hp.current.denominator))
      : 0;
  };

  // biome-ignore lint/complexity/noExcessiveCognitiveComplexity: 役割別の読み取りモデルを1箇所で組み立てる
  const buildView = (session: Session): GameView => {
    const role = session.role ?? "participant";
    const base = emptyView(role, options.roomId, options.roomCode ?? null);
    const selfPlayerId = session.playerId;
    const participant = selfPlayerId
      ? participants.get(selfPlayerId)
      : undefined;
    const assignment =
      selfPlayerId === null
        ? null
        : (state.assignments.get(selfPlayerId) ?? null);
    const hostAssignment =
      role === "host" ? [...state.assignments.values()][0] : undefined;
    const viewAssignment = assignment ?? hostAssignment ?? null;
    const question = viewAssignment
      ? activeQuestions.find(
          (candidate) => candidate.questionId === viewAssignment.questionId
        )
      : undefined;
    const pattern = question?.pattern;
    const displayBossHp = displayBossHpOf();
    const progress = state.battle?.progress;
    const connected = connectedParticipants();
    const allReady = connected.every((member) => member.ready);
    const canStart =
      role === "host" &&
      (!state.started || state.battle?.phase === "ended") &&
      connected.length >= 1 &&
      (state.battle?.phase === "ended" || allReady);
    const startReason = (() => {
      if (canStart) {
        return null;
      }
      if (role !== "host") {
        return "NOT_HOST";
      }
      if (connected.length === 0) {
        return "NOT_ENOUGH_PLAYERS";
      }
      if (!allReady) {
        return "NOT_READY";
      }
      if (!audioEnabled) {
        return "AUDIO_UNAVAILABLE";
      }
      return "INVALID_PHASE";
    })();

    const battleSummary: BattleSummaryView | undefined =
      state.battle?.phase === "ended"
        ? (() => {
            const teamPerfectRate =
              state.totalNotes > 0
                ? Math.round((state.perfectNotes / state.totalNotes) * 100)
                : 0;
            const outcome = outcomeOf(state.battle);
            return {
              completedRounds: state.battle.progress.completedRounds,
              maxComboStreak: state.maxComboStreak,
              maxRounds: state.battle.progress.maxRounds,
              rank: rankOf(outcome, teamPerfectRate),
              teamPerfectRate,
            };
          })()
        : undefined;

    return {
      ...base,
      availability: {
        ...base.availability,
        acknowledgeResult: state.battle?.phase === "resolve",
        createRoom: role === "host" && !state.started,
        enableHostAudio: role === "host" && !audioEnabled,
        joinRoom: false,
        leaveRoom: role === "participant" && session.connected,
        ready: role === "participant" && !participant?.pendingNextRound,
        startBattle: canStart,
        press:
          role === "participant" &&
          state.battle?.phase === "perform" &&
          participant?.session.connected === true &&
          state.eligible.includes(participant.playerId),
        release:
          role === "participant" &&
          state.battle?.phase === "perform" &&
          participant?.session.connected === true &&
          state.eligible.includes(participant.playerId),
        cancelInput:
          role === "participant" &&
          state.battle?.phase === "perform" &&
          participant?.session.connected === true,
        submitAttempt:
          role === "participant" &&
          (state.battle?.phase === "perform" ||
            state.battle?.phase === "collect") &&
          participant?.session.connected === true &&
          state.eligible.includes(participant.playerId),
      },
      availabilityReasons: startReason ? { startBattle: startReason } : {},
      battleId: state.started ? currentBattleId() : null,
      ...(battleSummary ? { battleSummary } : {}),
      boss: {
        bossId: "boss",
        hp: displayBossHp,
        lastDamage: lastDamageOf(),
        maxHp: options.maxHp,
      },
      connection: session.connected ? "online" : "offline",
      epoch: options.epoch,
      outcome: outcomeOf(state.battle),
      phase: state.battle?.phase ?? "lobby",
      players: playerViews(role === "participant" ? selfPlayerId : null),
      revision: state.revision,
      round:
        viewAssignment && pattern && progress
          ? {
              accompaniment: state.schedule
                ? createAccompanimentPlan({
                    bars: Math.max(1, Math.ceil(question.frameUnits / 16)),
                    countInBeats: 4,
                    startsAtServerMonoMs: asServerMonoMs(
                      state.schedule.startsAtMs
                    ),
                  })
                : EMPTY_ACCOMPANIMENT,
              assignment:
                assignment && role === "participant"
                  ? {
                      assignmentId: assignment.assignmentId,
                      exampleEndsAtUnits: assignment.exampleEndsAtUnits,
                      exampleStartsAtUnits: assignment.exampleStartsAtUnits,
                      patternId: assignment.patternId,
                      playerId: assignment.playerId,
                      questionId: assignment.questionId,
                    }
                  : null,
              bpm: options.bpm,
              completedRounds: progress.completedRounds,
              example: {
                ...(question.difficulty
                  ? { difficulty: question.difficulty }
                  : {}),
                ...(question.displayText
                  ? { displayText: question.displayText }
                  : {}),
                frameUnits: pattern.frameUnits,
                notes: pattern.notes.map((note) => ({
                  durationUnits: note.durationUnits,
                  startUnits: note.startUnits,
                })),
                patternId: question?.patternId ?? "",
                reading: question.displayReading
                  ? question.displayReading.normalize("NFC")
                  : pattern.kana.normalize("NFC"),
                rests: pattern.rests.map((rest) => ({
                  durationUnits: rest.durationUnits,
                  startUnits: rest.startUnits,
                })),
              },
              inputWindow: {
                endsAtServerMonoMs: asServerMonoMs(
                  state.schedule?.performEndsAtMs ?? 0
                ),
                startsAtServerMonoMs: asServerMonoMs(
                  state.schedule?.exampleEndsAtMs ?? 0
                ),
              },
              maxRounds: progress.maxRounds,
              showRhythmDuringInput: true,
            }
          : null,
      roundId: state.battle?.roundId ?? null,
      selfPlayerId,
      timing: {
        ...base.timing,
        nowServerMonoMs: asServerMonoMs(now()),
        phaseEndsAtServerMonoMs: asServerMonoMs(
          phaseEndsAt(state.schedule, state.battle?.phase ?? "lobby")
        ),
        phaseStartsAtServerMonoMs: asServerMonoMs(
          state.schedule?.startsAtMs ?? 0
        ),
      },
    };
  };

  const now = options.now ?? (() => 0);

  const phaseEndsAt = (
    schedule: RoundSchedule | null,
    phase: string
  ): number => {
    if (!schedule) {
      return 0;
    }
    if (phase === "count_in") {
      return schedule.countInEndsAtMs;
    }
    if (phase === "example" || phase === "question") {
      return schedule.exampleEndsAtMs;
    }
    if (phase === "perform") {
      return schedule.performEndsAtMs;
    }
    if (phase === "collect") {
      return schedule.collectEndsAtMs;
    }
    return 0;
  };

  const broadcast = (effects: ServerMessage[] = []) => {
    state = { ...state, revision: state.revision + 1 };
    for (const session of sessions.values()) {
      if (!session.connected) {
        continue;
      }
      send(session, { snapshot: buildView(session), type: "snapshot" });
      for (const effect of effects) {
        send(session, effect);
      }
    }
  };

  const reply = (session: Session, requestId: number, error?: string) => {
    send(session, {
      requestId,
      result: error ? { error, ok: false } : { ok: true },
      type: "action_result",
    });
  };

  const clearAllScores = () => {
    for (const participant of participants.values()) {
      participant.score = null;
    }
  };

  const selectEligiblePlayers = (
    connected: readonly Participant[]
  ): readonly PlayerId[] => {
    const readyIds = connected
      .filter((participant) => participant.ready)
      .map((participant) => participant.playerId);
    if (readyIds.length > 0) {
      return readyIds;
    }
    for (const participant of connected) {
      participant.ready = true;
    }
    return connected.map((participant) => participant.playerId);
  };

  const buildRoundSchedule = (
    eligible: readonly PlayerId[],
    assignments: ReadonlyMap<PlayerId, Assignment>
  ): RoundSchedule => {
    const unitMs = 60_000 / options.bpm / 4;
    const frameUnits = Math.max(
      ...eligible.map((playerId) => {
        const assignment = assignments.get(playerId);
        const question = activeQuestions.find(
          (candidate) => candidate.questionId === assignment?.questionId
        );
        return question?.frameUnits ?? 32;
      }),
      32
    );
    const earliestStart = now() + (options.scheduleLeadMs ?? 0);
    const barMs = 16 * unitMs;
    // 次問は直前の小節グリッドを引き継ぎ、集計の揺れで拍をずらさない。
    const startsAtMs = state.schedule
      ? state.schedule.startsAtMs +
        Math.ceil((earliestStart - state.schedule.startsAtMs) / barMs) * barMs
      : earliestStart;
    const countInEndsAtMs = startsAtMs + 4 * 4 * unitMs;
    const exampleEndsAtMs = countInEndsAtMs + frameUnits * unitMs;
    const performEndsAtMs = exampleEndsAtMs + frameUnits * unitMs;
    return {
      collectEndsAtMs: performEndsAtMs + (options.collectGraceMs ?? 500),
      countInEndsAtMs,
      exampleEndsAtMs,
      performEndsAtMs,
      startsAtMs,
    };
  };

  const prepareRound = (): boolean => {
    if (!state.battle) {
      return false;
    }
    const connected = connectedParticipants();
    if (connected.length === 0) {
      finishIfEveryoneLeft();
      return false;
    }
    const eligible = selectEligiblePlayers(connected);
    const roundId = asRoundId(`round-${state.roundIndex + 1}`);
    const prepared = runCommand(state.battle, {
      roundId,
      type: "prepare_round",
    });
    if (!prepared) {
      return false;
    }

    const assignmentResult = assignRound(
      {
        assignmentPolicyId,
        difficultyPolicyId,
        epoch: options.epoch,
        players: eligible,
        questions: activeQuestions.map((question) => ({
          frameUnits: question.frameUnits,
          patternId: question.patternId,
          questionId: question.questionId,
          units: question.units,
        })),
        roundIndex: state.roundIndex,
      },
      { assignmentPolicies: policies, difficultyPolicies: difficulties }
    );
    if (!assignmentResult.ok) {
      return false;
    }

    for (const participant of participants.values()) {
      participant.pendingNextRound = !eligible.includes(participant.playerId);
    }

    const schedule = buildRoundSchedule(eligible, assignmentResult.assignments);
    state = {
      ...state,
      assignments: assignmentResult.assignments,
      battle: {
        ...prepared,
        phase: options.now ? "count_in" : "perform",
      },
      eligible,
      lastInputCounts: new Map(),
      roundIndex: state.roundIndex + 1,
      schedule,
      submissions: new Map(),
    };
    return true;
  };

  let battleCounter = 1;
  const currentBattleId = () => asBattleId(`battle-${battleCounter}`);

  const applyRoundScores = (
    included: readonly PlayerId[],
    scores: readonly number[]
  ): Map<PlayerId, number> => {
    const lastScores = new Map<PlayerId, number>();
    for (const participant of participants.values()) {
      if (!included.includes(participant.playerId)) {
        participant.score = null;
      }
    }
    included.forEach((playerId, index) => {
      const value = scores[index] ?? 0;
      lastScores.set(playerId, value);
      const participant = participants.get(playerId);
      if (participant) {
        participant.score = value;
        participant.totalScore += value;
      }
    });
    return lastScores;
  };

  const buildResolvedEvent = (
    result: BattleState,
    roundId: RoundId,
    included: readonly PlayerId[],
    excluded: readonly PlayerId[],
    scores: readonly number[],
    comboMeta?: RoundComboMeta
  ): ServerMessage => {
    const damage = result.lastResolution?.damage ?? {
      denominator: 1,
      numerator: 0,
    };
    const hpBefore = result.lastResolution?.hpBefore ?? damage;
    const hpAfter = result.lastResolution?.hpAfter ?? damage;
    return {
      event: {
        battleId: currentBattleId(),
        epoch: options.epoch,
        eventId: result.lastResolution?.resultId ?? "round-result",
        occurredAtServerMonoMs: asServerMonoMs(state.revision),
        result: {
          ...(comboMeta ?? {}),
          damage: Number((damage.numerator / damage.denominator).toFixed(1)),
          denominator: scores.length,
          excludedPlayerIds: excluded,
          hpAfter: Number((hpAfter.numerator / hpAfter.denominator).toFixed(1)),
          hpBefore: Number(
            (hpBefore.numerator / hpBefore.denominator).toFixed(1)
          ),
          includedPlayerIds: [...included],
          resolvedAtServerMonoMs: asServerMonoMs(state.revision),
          resultId: result.lastResolution?.resultId ?? "round-result",
          roundId,
          scores: included.map((playerId, index) => {
            const breakdown = state.submissions.get(playerId);
            const assignment = state.assignments.get(playerId);
            const question = assignment
              ? activeQuestions.find(
                  (candidate) => candidate.questionId === assignment.questionId
                )
              : undefined;
            return {
              counts: {
                close: breakdown?.close ?? 0,
                extra: breakdown?.extra ?? 0,
                miss: breakdown?.miss ?? question?.pattern.notes.length ?? 0,
                perfect: breakdown?.perfect ?? 0,
              },
              playerId,
              score: scores[index] ?? 0,
            };
          }),
          totalScore: scores.reduce((total, score) => total + score, 0),
        },
        revision: state.revision,
        roundId,
        type: "round_resolved",
      },
      type: "event",
    };
  };

  const recoverEmptyRound = () => {
    if (!state.battle) {
      return;
    }
    if (connectedParticipants().length === 0) {
      finishIfEveryoneLeft();
      return;
    }
    clearAllScores();
    state = {
      ...state,
      battle: { ...state.battle, phase: "prepare" },
    };
    if (prepareRound()) {
      broadcast();
    } else {
      endBattle("all_players_disconnected");
    }
  };

  const tallyRoundNotes = (
    included: readonly PlayerId[]
  ): { readonly perfect: number; readonly total: number } => {
    let perfect = 0;
    let total = 0;
    for (const playerId of included) {
      const breakdown = state.submissions.get(playerId);
      if (breakdown) {
        perfect += breakdown.perfect;
        total += breakdown.perfect + breakdown.close + breakdown.miss;
        continue;
      }
      const assignment = state.assignments.get(playerId);
      const question = assignment
        ? activeQuestions.find(
            (candidate) => candidate.questionId === assignment.questionId
          )
        : undefined;
      total += question?.pattern.notes.length ?? 0;
    }
    return { perfect, total };
  };

  const computeRoundCombo = (scores: readonly number[]) => {
    if (!options.useComboSyncDamage) {
      return { ok: true as const, value: null };
    }
    const comboResult = calculateComboSyncRound({
      maxScore: options.scoreMax,
      prevComboStreak: state.comboStreak,
      scores,
    });
    if (!comboResult.ok) {
      return { ok: false as const };
    }
    return {
      ok: true as const,
      value: {
        damage: comboResult.damage,
        meta: {
          comboStreak: comboResult.nextComboStreak,
          damageMultiplier:
            Math.round(
              (comboResult.multiplier.numerator * 100) /
                comboResult.multiplier.denominator
            ) / 100,
          syncBonus: comboResult.syncBonus,
        },
        nextComboStreak: comboResult.nextComboStreak,
      },
    };
  };

  const resolveCurrentRound = () => {
    const roundId = state.battle?.roundId;
    if (!(state.battle && roundId)) {
      return;
    }
    const included = state.eligible.filter(
      (playerId) => participants.get(playerId)?.session.connected === true
    );
    if (included.length === 0) {
      recoverEmptyRound();
      return;
    }
    const excluded = state.eligible.filter(
      (playerId) => !included.includes(playerId)
    );
    const scores = included.map(
      (playerId) => state.submissions.get(playerId)?.score ?? 0
    );
    const combo = computeRoundCombo(scores);
    if (!combo.ok) {
      return;
    }
    const result = runCommand(state.battle, {
      ...(combo.value ? { damageOverride: combo.value.damage } : {}),
      revision: state.battle.revision + 1,
      roundId,
      scores,
      type: "resolve_round",
    });
    if (!result) {
      return;
    }

    const roundNotes = tallyRoundNotes(included);
    const nextComboStreak = combo.value?.nextComboStreak ?? state.comboStreak;
    const lastScores = applyRoundScores(included, scores);
    const resolvedEvent = buildResolvedEvent(
      result,
      roundId,
      included,
      excluded,
      scores,
      combo.value?.meta
    );

    state = {
      ...state,
      battle: result,
      comboStreak: nextComboStreak,
      lastScores,
      maxComboStreak: Math.max(state.maxComboStreak, nextComboStreak),
      perfectNotes: state.perfectNotes + roundNotes.perfect,
      totalNotes: state.totalNotes + roundNotes.total,
    };
    const ongoing = result.progress.outcome === "ongoing";
    broadcast();
    for (const session of sessions.values()) {
      if (session.connected) {
        send(session, resolvedEvent);
      }
    }
    if (ongoing && prepareRound()) {
      broadcast();
    }
  };

  const runCommand = (
    battle: BattleState,
    command: BattleCommand
  ): BattleState | null => {
    const result = applyCommand(battle, command);
    return result.ok ? result.state : null;
  };

  const finishIfEveryoneLeft = () => {
    if (!(state.started && state.battle)) {
      return;
    }
    if (connectedParticipants().length > 0) {
      return;
    }
    const result = runCommand(state.battle, {
      reason: "all_players_disconnected",
      type: "end_battle",
    });
    if (result) {
      state = { ...state, battle: result };
      broadcast();
    }
  };

  const emitNoteJudged = (
    session: Session,
    playerId: PlayerId,
    score: ScoreBreakdown,
    inputSequence: number
  ) => {
    const verdict =
      score.judgments.find(
        (judgment) => judgment.inputIndex === inputSequence - 1
      )?.verdict ?? "miss";
    send(session, {
      event: {
        battleId: currentBattleId(),
        epoch: options.epoch,
        eventId: `note-${playerId}-${state.battle?.roundId ?? ""}-${inputSequence}`,
        inputSequence,
        occurredAtServerMonoMs: asServerMonoMs(now()),
        playerId,
        revision: state.revision,
        roundId: state.battle?.roundId ?? null,
        serverMonoMs: asServerMonoMs(now()),
        type: "note_judged",
        verdict,
      } as never,
      type: "event",
    });
  };

  // biome-ignore lint/complexity/noExcessiveCognitiveComplexity: メッセージ種別ごとの分岐を1箇所に保つ
  const handle = (session: Session, message: ClientMessage) => {
    switch (message.type) {
      case "create_room":
        if (session.role !== null) {
          reply(session, message.requestId, "INVALID_PHASE");
          return;
        }
        session.role = "host";
        reply(session, message.requestId);
        broadcast();
        return;

      case "join_room": {
        if (
          message.roomCode.trim().toUpperCase() !==
          (options.roomCode ?? options.roomId).trim().toUpperCase()
        ) {
          reply(session, message.requestId, "CONFIG_INVALID");
          return;
        }
        if (session.role !== null) {
          reply(session, message.requestId, "INVALID_PHASE");
          return;
        }
        if (!state.started || state.battle?.phase === "ended") {
          pruneDisconnectedParticipants();
        } else if (participants.size >= options.maxPlayers) {
          for (const [id, participant] of participants) {
            if (
              !(participant.session.connected || state.eligible.includes(id))
            ) {
              participants.delete(id);
            }
          }
        }
        if (connectedParticipants().length >= options.maxPlayers) {
          reply(session, message.requestId, "ROOM_FULL");
          return;
        }
        playerCounter += 1;
        const playerId = asPlayerId(`player-${playerCounter}`);
        const participant: Participant = {
          avatarShape: message.avatarShape ?? "square",
          avatarCoreShape: message.avatarCoreShape ?? "circle",
          displayName: message.displayName ?? "参加者",
          pendingNextRound: state.started,
          playerId,
          ready: false,
          score: null,
          session,
          totalScore: 0,
        };
        participants.set(playerId, participant);
        session.playerId = playerId;
        session.role = "participant";
        reply(session, message.requestId);
        broadcast();
        return;
      }

      case "ready": {
        const participant = session.playerId
          ? participants.get(session.playerId)
          : undefined;
        if (!participant) {
          reply(session, message.requestId, "INVALID_PHASE");
          return;
        }
        participant.ready = true;
        if (state.started && state.battle?.phase !== "ended") {
          participant.pendingNextRound = true;
        }
        reply(session, message.requestId);
        broadcast();
        return;
      }

      case "enable_host_audio":
        if (session.role !== "host") {
          reply(session, message.requestId, "NOT_HOST");
          return;
        }
        if (!options.audio.isReady()) {
          reply(session, message.requestId, "AUDIO_UNAVAILABLE");
          return;
        }
        audioEnabled = true;
        reply(session, message.requestId);
        broadcast();
        return;

      case "start_battle": {
        if (session.role !== "host") {
          reply(session, message.requestId, "NOT_HOST");
          return;
        }
        if (state.started && state.battle?.phase !== "ended") {
          reply(session, message.requestId, "INVALID_PHASE");
          return;
        }
        const restarting = state.battle?.phase === "ended";
        const condition = checkStartConditions({
          audioReady: audioEnabled,
          participants: connectedParticipants().map((participant) => ({
            ready: restarting ? true : participant.ready,
          })),
        });
        if (!condition.ok) {
          reply(session, message.requestId, condition.error);
          return;
        }
        const created = createBattleState({
          epoch: options.epoch,
          maxHp: options.maxHp,
          maxRounds: options.maxRounds,
          scoreMax: options.scoreMax,
        });
        const started = runCommand(created, { type: "start_battle" });
        if (!started) {
          reply(session, message.requestId, "INVALID_PHASE");
          return;
        }
        pruneDisconnectedParticipants();
        if (restarting) {
          if (options.selectQuestions) {
            activeQuestions = options.selectQuestions();
          }
          battleCounter += 1;
        }
        for (const participant of connectedParticipants()) {
          if (restarting) {
            participant.ready = true;
          }
          participant.pendingNextRound = false;
          participant.score = null;
          participant.totalScore = 0;
        }
        state = {
          ...state,
          assignments: new Map(),
          battle: started,
          comboStreak: 0,
          eligible: [],
          lastInputCounts: new Map(),
          lastScores: new Map(),
          maxComboStreak: 0,
          perfectNotes: 0,
          roundIndex: 0,
          schedule: null,
          started: true,
          submissions: new Map(),
          totalNotes: 0,
        };
        prepareRound();
        reply(session, message.requestId);
        broadcast();
        return;
      }

      case "submit_attempt": {
        const participant = session.playerId
          ? participants.get(session.playerId)
          : undefined;
        if (!participant) {
          reply(session, message.requestId, "NOT_HOST");
          return;
        }
        if (message.playerId !== participant.playerId) {
          reply(session, message.requestId, "FORBIDDEN");
          return;
        }
        const { battle } = state;
        if (battle?.phase !== "perform" && battle?.phase !== "collect") {
          reply(session, message.requestId, "INVALID_PHASE");
          return;
        }
        if (
          battle.roundId !== message.roundId ||
          options.epoch !== message.epoch
        ) {
          reply(session, message.requestId, "INVALID_PHASE");
          return;
        }
        if (state.schedule) {
          const windowMs =
            state.schedule.performEndsAtMs - state.schedule.exampleEndsAtMs;
          const invalid = message.played.some(
            (note) =>
              !(
                Number.isFinite(note.startMs) &&
                Number.isFinite(note.durationMs)
              ) ||
              note.startMs < -Math.max(500, options.windows.closeWindowMs) ||
              note.durationMs < 0 ||
              note.startMs > windowMs + 1000 ||
              note.durationMs > windowMs + 1000
          );
          if (message.played.length > 256 || invalid) {
            reply(session, message.requestId, "INVALID_PHASE");
            return;
          }
        }
        const assignment = state.assignments.get(participant.playerId);
        const question = activeQuestions.find(
          (candidate) => candidate.questionId === assignment?.questionId
        );
        if (!question) {
          reply(session, message.requestId, "CONFIG_INVALID");
          return;
        }
        const scored = options.scoring.score({
          pattern: question.pattern,
          played: message.played,
          timing: { bpm: options.bpm, windows: options.windows },
        });
        if (!scored.ok) {
          reply(session, message.requestId, scored.error);
          return;
        }
        const previousCount =
          state.lastInputCounts.get(participant.playerId) ?? 0;
        const wasSubmitted = state.submissions.has(participant.playerId);
        if (message.played.length >= previousCount) {
          state.submissions.set(participant.playerId, scored.score);
          if (message.played.length > previousCount) {
            emitNoteJudged(
              session,
              participant.playerId,
              scored.score,
              message.played.length
            );
          }
          state.lastInputCounts.set(
            participant.playerId,
            message.played.length
          );
        }
        reply(session, message.requestId);
        if (!wasSubmitted && state.submissions.has(participant.playerId)) {
          broadcast();
        }
        if (
          !(options.now && state.schedule) &&
          state.eligible.every((playerId) => state.submissions.has(playerId))
        ) {
          resolveCurrentRound();
        }
        return;
      }

      case "acknowledge_result":
        reply(session, message.requestId);
        return;

      case "leave_room":
        session.connected = false;
        if (session.playerId) {
          const participant = participants.get(session.playerId);
          if (participant) {
            participant.session.connected = false;
          }
        }
        if (!state.started || state.battle?.phase === "ended") {
          pruneDisconnectedParticipants();
        }
        reply(session, message.requestId);
        broadcast();
        finishIfEveryoneLeft();
        return;

      default:
        throw new Error(`unhandled message: ${JSON.stringify(message)}`);
    }
  };

  const advance = (nowServerMonoMs: number) => {
    const { battle, schedule } = state;
    if (!(battle && schedule) || battle.phase === "ended") {
      return;
    }
    if (
      battle.phase === "count_in" &&
      nowServerMonoMs >= schedule.countInEndsAtMs
    ) {
      clearAllScores();
      state = { ...state, battle: { ...battle, phase: "example" } };
      broadcast();
      return;
    }
    if (
      battle.phase === "example" &&
      nowServerMonoMs >= schedule.exampleEndsAtMs
    ) {
      state = { ...state, battle: { ...battle, phase: "perform" } };
      broadcast();
      return;
    }
    if (
      battle.phase === "perform" &&
      nowServerMonoMs >= schedule.performEndsAtMs
    ) {
      state = { ...state, battle: { ...battle, phase: "collect" } };
      broadcast();
      return;
    }
    if (
      battle.phase === "collect" &&
      nowServerMonoMs >= schedule.collectEndsAtMs
    ) {
      resolveCurrentRound();
    }
  };

  const endBattle = (reason: BattleEndCommandReason): boolean => {
    if (!state.battle || state.battle.phase === "ended") {
      return false;
    }
    const ended = runCommand(state.battle, { reason, type: "end_battle" });
    if (!ended) {
      return false;
    }
    state = { ...state, battle: ended, schedule: null };
    broadcast();
    return true;
  };

  const getStateSummary = (): RoomEngineSummary => ({
    audioEnabled,
    battleId: state.started ? currentBattleId() : null,
    bossHp: displayBossHpOf(),
    maxHp: options.maxHp,
    phase: state.battle?.phase ?? "lobby",
    players: [...participants.values()].map((participant) => ({
      avatarCoreShape: participant.avatarCoreShape,
      avatarShape: participant.avatarShape,
      connected: participant.session.connected,
      displayName: participant.displayName,
      pendingNextRound: participant.pendingNextRound,
      playerId: participant.playerId,
      ready: participant.ready,
      score: participant.score,
      totalScore: participant.totalScore,
    })),
    roomCode: options.roomCode ?? null,
    roomId: options.roomId,
    roundId: state.battle?.roundId ?? null,
  });

  const resetToLobbyState = () => {
    pruneDisconnectedParticipants();
    if (options.selectQuestions) {
      activeQuestions = options.selectQuestions();
    }
    battleCounter += 1;
    for (const participant of connectedParticipants()) {
      participant.score = null;
      participant.totalScore = 0;
      participant.pendingNextRound = false;
      participant.ready = true;
    }
    state = {
      ...state,
      assignments: new Map(),
      battle: null,
      comboStreak: 0,
      eligible: [],
      lastInputCounts: new Map(),
      lastScores: new Map(),
      maxComboStreak: 0,
      perfectNotes: 0,
      roundIndex: 0,
      schedule: null,
      started: false,
      submissions: new Map(),
      totalNotes: 0,
    };
    broadcast();
  };

  const returnToLobby = () => {
    resetToLobbyState();
  };

  const abortBattle = (): boolean => {
    const wasActive =
      state.started && state.battle !== null && state.battle.phase !== "ended";
    if (wasActive && state.battle) {
      runCommand(state.battle, {
        reason: "operator_aborted",
        type: "end_battle",
      });
    }
    resetToLobbyState();
    return wasActive;
  };

  const kickPlayer = (playerId: PlayerId): boolean => {
    const participant = participants.get(playerId);
    if (!participant) {
      return false;
    }
    participants.delete(playerId);
    const nextAssignments = new Map(state.assignments);
    nextAssignments.delete(playerId);
    const nextLastScores = new Map(state.lastScores);
    nextLastScores.delete(playerId);
    state.submissions.delete(playerId);
    state.lastInputCounts.delete(playerId);
    state = {
      ...state,
      assignments: nextAssignments,
      eligible: state.eligible.filter((id) => id !== playerId),
      lastScores: nextLastScores,
    };
    participant.session.connected = false;
    participant.session.listeners.clear();
    sessions.delete(participant.session.sessionId);
    broadcast();
    if (state.started && state.battle && state.battle.phase !== "ended") {
      finishIfEveryoneLeft();
    }
    return true;
  };

  const clearRoom = (): number => {
    const evictedCount = participants.size;
    for (const participant of participants.values()) {
      participant.session.connected = false;
      participant.session.listeners.clear();
      sessions.delete(participant.session.sessionId);
    }
    participants.clear();
    if (options.selectQuestions) {
      activeQuestions = options.selectQuestions();
    }
    battleCounter += 1;
    state = {
      ...state,
      assignments: new Map(),
      battle: null,
      comboStreak: 0,
      eligible: [],
      lastInputCounts: new Map(),
      lastScores: new Map(),
      maxComboStreak: 0,
      perfectNotes: 0,
      roundIndex: 0,
      schedule: null,
      started: false,
      submissions: new Map(),
      totalNotes: 0,
    };
    broadcast();
    return evictedCount;
  };

  return {
    abortBattle,
    advance,
    clearRoom,
    endBattle,
    getStateSummary,
    kickPlayer,
    returnToLobby,
    connect: (sessionId) => {
      const session: Session = {
        connected: true,
        listeners: new Set(),
        playerId: null,
        ready: false,
        role: null,
        sessionId,
      };
      sessions.set(sessionId, session);
      send(session, { snapshot: buildView(session), type: "snapshot" });

      return {
        dispose: () => {
          session.connected = false;
          session.listeners.clear();
          sessions.delete(sessionId);
          if (session.role === "participant") {
            finishIfEveryoneLeft();
          }
          broadcast();
        },
        send: (message) => handle(session, message),
        state: () => (session.connected ? "connected" : "disconnected"),
        subscribe: (listener) => {
          session.listeners.add(listener);
          return () => {
            session.listeners.delete(listener);
          };
        },
      };
    },
  };
}
