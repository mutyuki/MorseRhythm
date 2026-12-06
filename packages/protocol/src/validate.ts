import type {
  AttemptId,
  BattleId,
  ClientMonoMs,
  PlayerId,
  RoundId,
  ServerMonoMs,
} from "@morse/domain";
import type { ProtocolAccompanimentPlan } from "./accompaniment.ts";
import { ACCOMPANIMENT_BEAT_ROLES } from "./accompaniment.ts";
import type { ProtocolError, ValidationResult } from "./errors.ts";
import type {
  BattleEndedMessage,
  BattleScope,
  InputEdge,
  ProtocolMessage,
  ProtocolMessageType,
  RoundPlan,
  RoundPlanAssignment,
} from "./messages.ts";
import { PROTOCOL_MESSAGE_TYPES } from "./messages.ts";

export const MAX_MESSAGE_BYTES = 65_536;
export const MAX_INPUTS = 512;
const MAX_STRING_LENGTH = 256;
const ID_PATTERN = /^[A-Za-z0-9:_-]{1,64}$/u;
const INPUT_KINDS = new Set(["cancel", "press", "release"]);
const ATTEMPT_ACK_STATUS = new Set(["accepted", "duplicate"]);
const MESSAGE_TYPE_SET = new Set<string>(PROTOCOL_MESSAGE_TYPES);
const ROLE_SET = new Set(["host", "participant"]);
const BATTLE_END_REASONS = new Set([
  "all_players_disconnected",
  "host_disconnected",
]);

export interface ValidateOptions {
  /** 実バイト数が分かっている場合に渡す（未指定ならJSONのUTF-8長）。 */
  readonly sizeBytes?: number;
}

function utf8Length(text: string): number {
  let bytes = 0;
  for (const character of text) {
    const code = character.codePointAt(0) ?? 0;
    if (code <= 0x7f) {
      bytes += 1;
    } else if (code <= 0x7_ff) {
      bytes += 2;
    } else if (code <= 0xff_ff) {
      bytes += 3;
    } else {
      bytes += 4;
    }
  }
  return bytes;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fail(errors: ProtocolError[]): ValidationResult<ProtocolMessage> {
  return { errors, ok: false };
}

function readId(
  value: Record<string, unknown>,
  key: string,
  errors: ProtocolError[]
): string | null {
  const raw = value[key];
  if (typeof raw !== "string" || !ID_PATTERN.test(raw)) {
    errors.push({ code: "INVALID_ID", path: key });
    return null;
  }
  return raw;
}

function readString(
  value: Record<string, unknown>,
  key: string,
  errors: ProtocolError[]
): string | null {
  const raw = value[key];
  if (
    typeof raw !== "string" ||
    raw.length === 0 ||
    raw.length > MAX_STRING_LENGTH
  ) {
    errors.push({ code: "INVALID_MESSAGE", path: key });
    return null;
  }
  return raw;
}

function readFinite(
  value: Record<string, unknown>,
  key: string,
  path: string,
  errors: ProtocolError[]
): number | null {
  const raw = value[key];
  if (typeof raw !== "number" || !Number.isFinite(raw)) {
    errors.push({ code: "INVALID_TIME", path: `${path}${key}` });
    return null;
  }
  return raw;
}

function readOptionalBoolean(
  value: Record<string, unknown>,
  key: string,
  path: string,
  errors: ProtocolError[]
): boolean | null | undefined {
  const raw = value[key];
  if (raw === undefined) {
    return undefined;
  }
  if (typeof raw !== "boolean") {
    errors.push({ code: "INVALID_MESSAGE", path: `${path}${key}` });
    return null;
  }
  return raw;
}

function readInteger(
  value: Record<string, unknown>,
  key: string,
  errors: ProtocolError[]
): number | null {
  const raw = value[key];
  if (typeof raw !== "number" || !Number.isInteger(raw) || raw < 0) {
    errors.push({ code: "INVALID_MESSAGE", path: key });
    return null;
  }
  return raw;
}

const DISPLAY_NAME_MAX = 12;

/** NFKC→trim→1〜12コードポイント。制御・双方向制御文字を拒否する。 */
export function normalizeDisplayName(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const normalized = value.normalize("NFKC").trim();
  const codePoints = [...normalized];
  for (const char of codePoints) {
    const codePoint = char.codePointAt(0) ?? 0;
    const isControl = codePoint <= 0x1f || codePoint === 0x7f;
    const isBidi =
      (codePoint >= 0x20_2a && codePoint <= 0x20_2e) ||
      (codePoint >= 0x20_66 && codePoint <= 0x20_69);
    if (isControl || isBidi) {
      return null;
    }
  }
  if (codePoints.length < 1 || codePoints.length > DISPLAY_NAME_MAX) {
    return null;
  }
  return normalized;
}

function readEnvelope(
  value: Record<string, unknown>,
  errors: ProtocolError[]
): {
  connectionSessionId: string;
  messageId: string;
  requestId?: number;
} | null {
  const requestIdRaw = value.requestId;
  const requestId =
    typeof requestIdRaw === "number" &&
    Number.isInteger(requestIdRaw) &&
    requestIdRaw >= 0
      ? requestIdRaw
      : undefined;
  const messageId = readId(value, "messageId", errors);
  const connectionSessionId = readId(value, "connectionSessionId", errors);
  if (value.protocolVersion !== "1") {
    errors.push({ code: "INVALID_MESSAGE", path: "protocolVersion" });
  }
  return messageId && connectionSessionId
    ? {
        connectionSessionId,
        messageId,
        ...(requestId === undefined ? {} : { requestId }),
      }
    : null;
}

function readBattleScope(
  value: Record<string, unknown>,
  errors: ProtocolError[]
): BattleScope | null {
  const battleId = readId(value, "battleId", errors);
  const roundId = readId(value, "roundId", errors);
  const epoch = readInteger(value, "epoch", errors);
  if (battleId === null || roundId === null || epoch === null) {
    return null;
  }
  return {
    battleId: battleId as BattleId,
    epoch,
    roundId: roundId as RoundId,
  };
}

function readInputs(
  value: Record<string, unknown>,
  errors: ProtocolError[]
): InputEdge[] | null {
  const raw = value.inputs;
  if (!Array.isArray(raw)) {
    errors.push({ code: "INVALID_MESSAGE", path: "inputs" });
    return null;
  }
  if (raw.length > MAX_INPUTS) {
    errors.push({ code: "TOO_MANY_INPUTS", path: "inputs" });
    return null;
  }

  const inputs: InputEdge[] = [];
  let previous = -1;
  for (const [index, entry] of raw.entries()) {
    if (!isRecord(entry)) {
      errors.push({ code: "INVALID_MESSAGE", path: `inputs[${index}]` });
      continue;
    }
    const { sequence } = entry;
    if (
      typeof sequence !== "number" ||
      !Number.isInteger(sequence) ||
      sequence < 0 ||
      sequence <= previous
    ) {
      errors.push({
        code: "INVALID_SEQUENCE",
        path: `inputs[${index}].sequence`,
      });
      continue;
    }
    previous = sequence;
    const occurredAt = entry.occurredAtClientMonoMs;
    if (typeof occurredAt !== "number" || !Number.isFinite(occurredAt)) {
      errors.push({
        code: "INVALID_TIME",
        path: `inputs[${index}].occurredAtClientMonoMs`,
      });
      continue;
    }
    if (typeof entry.kind !== "string" || !INPUT_KINDS.has(entry.kind)) {
      errors.push({ code: "INVALID_MESSAGE", path: `inputs[${index}].kind` });
      continue;
    }
    inputs.push({
      kind: entry.kind as InputEdge["kind"],
      occurredAtClientMonoMs: occurredAt as ClientMonoMs,
      sequence,
    });
  }
  return inputs;
}

function readAccompaniment(
  raw: unknown,
  errors: ProtocolError[]
): ProtocolAccompanimentPlan | null {
  if (!(isRecord(raw) && isRecord(raw.meter))) {
    errors.push({ code: "INVALID_ACCOMPANIMENT", path: "accompaniment" });
    return null;
  }
  if (raw.meter.beatsPerBar !== 4 || raw.meter.beatUnit !== 4) {
    errors.push({ code: "INVALID_ACCOMPANIMENT", path: "accompaniment.meter" });
  }
  if (
    typeof raw.bars !== "number" ||
    !Number.isInteger(raw.bars) ||
    raw.bars < 0
  ) {
    errors.push({ code: "INVALID_ACCOMPANIMENT", path: "accompaniment.bars" });
  }
  if (
    typeof raw.startsAtServerMonoMs !== "number" ||
    !Number.isFinite(raw.startsAtServerMonoMs)
  ) {
    errors.push({
      code: "INVALID_TIME",
      path: "accompaniment.startsAtServerMonoMs",
    });
  }

  const beats: {
    atUnits: number;
    role: (typeof ACCOMPANIMENT_BEAT_ROLES)[number];
  }[] = [];
  let previousAt = -1;
  if (!Array.isArray(raw.beats)) {
    errors.push({ code: "INVALID_ACCOMPANIMENT", path: "accompaniment.beats" });
    return null;
  }
  for (const [index, beat] of raw.beats.entries()) {
    if (!isRecord(beat)) {
      errors.push({
        code: "INVALID_ACCOMPANIMENT",
        path: `accompaniment.beats[${index}]`,
      });
      continue;
    }
    if (
      typeof beat.atUnits !== "number" ||
      !Number.isFinite(beat.atUnits) ||
      beat.atUnits < 0 ||
      beat.atUnits <= previousAt
    ) {
      errors.push({
        code: "INVALID_ACCOMPANIMENT",
        path: `accompaniment.beats[${index}].atUnits`,
      });
      continue;
    }
    if (
      typeof beat.role !== "string" ||
      !(ACCOMPANIMENT_BEAT_ROLES as readonly string[]).includes(beat.role)
    ) {
      errors.push({
        code: "INVALID_ACCOMPANIMENT",
        path: `accompaniment.beats[${index}].role`,
      });
      continue;
    }
    previousAt = beat.atUnits;
    beats.push({
      atUnits: beat.atUnits,
      role: beat.role as (typeof ACCOMPANIMENT_BEAT_ROLES)[number],
    });
  }

  if (errors.length > 0) {
    return null;
  }
  return {
    bars: raw.bars as number,
    beats,
    meter: { beatUnit: 4, beatsPerBar: 4 },
    startsAtServerMonoMs: raw.startsAtServerMonoMs as ServerMonoMs,
  };
}

function readAssignments(
  raw: unknown,
  errors: ProtocolError[]
): RoundPlanAssignment[] | null {
  if (!Array.isArray(raw)) {
    errors.push({ code: "INVALID_MESSAGE", path: "plan.assignments" });
    return null;
  }
  const assignments: RoundPlanAssignment[] = [];
  for (const [index, entry] of raw.entries()) {
    const path = `plan.assignments[${index}]`;
    if (!isRecord(entry)) {
      errors.push({ code: "INVALID_MESSAGE", path });
      continue;
    }
    const assignmentId = readId(entry, "assignmentId", errors);
    const playerId = readId(entry, "playerId", errors);
    const questionId = readString(entry, "questionId", errors);
    const patternId = readString(entry, "patternId", errors);
    const start = entry.exampleStartsAtUnits;
    const end = entry.exampleEndsAtUnits;
    const startValue =
      typeof start === "number" && Number.isFinite(start) && start >= 0
        ? start
        : null;
    if (startValue === null) {
      errors.push({
        code: "INVALID_MESSAGE",
        path: `${path}.exampleStartsAtUnits`,
      });
    }
    if (
      typeof end !== "number" ||
      !Number.isFinite(end) ||
      (startValue !== null && end <= startValue)
    ) {
      errors.push({
        code: "INVALID_MESSAGE",
        path: `${path}.exampleEndsAtUnits`,
      });
    }
    if (assignmentId && playerId && questionId && patternId) {
      assignments.push({
        assignmentId,
        exampleEndsAtUnits: end as number,
        exampleStartsAtUnits: start as number,
        patternId,
        playerId: playerId as PlayerId,
        questionId,
      });
    }
  }
  return assignments;
}

function readRoundPlan(
  raw: unknown,
  errors: ProtocolError[]
): RoundPlan | null {
  if (!isRecord(raw)) {
    errors.push({ code: "INVALID_MESSAGE", path: "plan" });
    return null;
  }
  const roundId = readId(raw, "roundId", errors);
  const epoch = readInteger(raw, "epoch", errors);
  const { bpm } = raw;
  if (typeof bpm !== "number" || !Number.isFinite(bpm) || bpm <= 0) {
    errors.push({ code: "INVALID_MESSAGE", path: "plan.bpm" });
  }
  const configVersion = readString(raw, "configVersion", errors);
  const assignments = readAssignments(raw.assignments, errors);
  const accompaniment = readAccompaniment(raw.accompaniment, errors);
  if (!isRecord(raw.schedule)) {
    errors.push({ code: "INVALID_MESSAGE", path: "plan.schedule" });
    return null;
  }
  const start = raw.schedule.startsAtServerMonoMs;
  const end = raw.schedule.endsAtServerMonoMs;
  if (typeof start !== "number" || !Number.isFinite(start)) {
    errors.push({
      code: "INVALID_TIME",
      path: "plan.schedule.startsAtServerMonoMs",
    });
  }
  if (typeof end !== "number" || !Number.isFinite(end) || end <= 0) {
    errors.push({
      code: "INVALID_TIME",
      path: "plan.schedule.endsAtServerMonoMs",
    });
  }
  if (
    errors.length > 0 ||
    roundId === null ||
    epoch === null ||
    configVersion === null ||
    !assignments ||
    !accompaniment
  ) {
    return null;
  }
  return {
    accompaniment,
    assignments,
    bpm: bpm as number,
    configVersion,
    epoch,
    roundId: roundId as RoundId,
    schedule: {
      endsAtServerMonoMs: end as ServerMonoMs,
      startsAtServerMonoMs: start as ServerMonoMs,
    },
  };
}

function baseOf<T extends ProtocolMessageType>(
  type: T,
  envelope: {
    connectionSessionId: string;
    messageId: string;
    requestId?: number;
  }
) {
  return {
    connectionSessionId: envelope.connectionSessionId,
    messageId: envelope.messageId,
    protocolVersion: "1" as const,
    ...(envelope.requestId === undefined
      ? {}
      : { requestId: envelope.requestId }),
    type,
  };
}

// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: 20種のメッセージを1つの検証入口に保つ
function validateBody(
  raw: Record<string, unknown>,
  type: ProtocolMessageType,
  envelope: {
    connectionSessionId: string;
    messageId: string;
    requestId?: number;
  },
  errors: ProtocolError[]
): ProtocolMessage | null {
  switch (type) {
    case "create_room":
    case "ready":
    case "start_battle":
    case "leave_room":
      return { ...baseOf(type, envelope) };
    case "join_room": {
      const roomCode = readString(raw, "roomCode", errors);
      const displayName = normalizeDisplayName(raw.displayName);
      if (displayName === null) {
        errors.push({ code: "INVALID_NAME", path: "displayName" });
      }
      const { avatarShape } = raw;
      const avatarCoreShape = raw.avatarCoreShape ?? "circle";
      if (
        avatarCoreShape !== "square" &&
        avatarCoreShape !== "triangle" &&
        avatarCoreShape !== "circle"
      ) {
        errors.push({ code: "INVALID_AVATAR", path: "avatarCoreShape" });
        return null;
      }
      if (
        avatarShape !== "square" &&
        avatarShape !== "triangle" &&
        avatarShape !== "circle"
      ) {
        errors.push({ code: "INVALID_AVATAR", path: "avatarShape" });
      }
      return roomCode &&
        displayName &&
        (avatarShape === "square" ||
          avatarShape === "triangle" ||
          avatarShape === "circle")
        ? {
            ...baseOf(type, envelope),
            avatarShape,
            ...(raw.avatarCoreShape === undefined ? {} : { avatarCoreShape }),
            displayName,
            roomCode,
          }
        : null;
    }
    case "clock_probe": {
      const clientMonoMs = readFinite(raw, "clientMonoMs", "", errors);
      return clientMonoMs === null
        ? null
        : {
            ...baseOf(type, envelope),
            clientMonoMs: clientMonoMs as ClientMonoMs,
          };
    }
    case "round_plan_ready": {
      const scope = readBattleScope(raw, errors);
      const planId = readId(raw, "planId", errors);
      return scope && planId
        ? { ...baseOf(type, envelope), ...scope, planId }
        : null;
    }
    case "submit_attempt": {
      const scope = readBattleScope(raw, errors);
      const attemptId = readId(raw, "attemptId", errors);
      const inputs = readInputs(raw, errors);
      return scope && attemptId && inputs
        ? {
            ...baseOf(type, envelope),
            ...scope,
            attemptId: attemptId as AttemptId,
            inputs,
          }
        : null;
    }
    case "audio_ready": {
      if (typeof raw.audioReady !== "boolean") {
        errors.push({ code: "INVALID_MESSAGE", path: "audioReady" });
        return null;
      }
      return { ...baseOf(type, envelope), audioReady: raw.audioReady };
    }
    case "audio_plan_ready": {
      const scope = readBattleScope(raw, errors);
      const planId = readId(raw, "planId", errors);
      if (typeof raw.ready !== "boolean") {
        errors.push({ code: "INVALID_MESSAGE", path: "ready" });
      }
      return scope && planId && typeof raw.ready === "boolean"
        ? { ...baseOf(type, envelope), ...scope, planId, ready: raw.ready }
        : null;
    }
    case "runtime_fault": {
      const code = readString(raw, "code", errors);
      return code ? { ...baseOf(type, envelope), code } : null;
    }
    case "joined": {
      const playerId = readId(raw, "playerId", errors);
      const roomId = readId(raw, "roomId", errors);
      if (typeof raw.role !== "string" || !ROLE_SET.has(raw.role)) {
        errors.push({ code: "INVALID_MESSAGE", path: "role" });
      }
      return playerId &&
        roomId &&
        typeof raw.role === "string" &&
        ROLE_SET.has(raw.role)
        ? {
            ...baseOf(type, envelope),
            playerId: playerId as PlayerId,
            role: raw.role as "host" | "participant",
            roomId,
          }
        : null;
    }
    case "room_snapshot":
      return { ...baseOf(type, envelope), snapshot: raw.snapshot };
    case "clock_reply": {
      const clientMonoMs = readFinite(raw, "clientMonoMs", "", errors);
      const serverMonoMs = readFinite(raw, "serverMonoMs", "", errors);
      const replyToMessageId = readId(raw, "replyToMessageId", errors);
      return clientMonoMs !== null && serverMonoMs !== null && replyToMessageId
        ? {
            ...baseOf(type, envelope),
            clientMonoMs: clientMonoMs as ClientMonoMs,
            replyToMessageId,
            serverMonoMs: serverMonoMs as ServerMonoMs,
          }
        : null;
    }
    case "round_plan": {
      const plan = readRoundPlan(raw.plan, errors);
      return plan ? { ...baseOf(type, envelope), plan } : null;
    }
    case "schedule_committed": {
      const scope = readBattleScope(raw, errors);
      const planId = readId(raw, "planId", errors);
      const startsAt = readFinite(raw, "startsAtServerMonoMs", "", errors);
      return scope && planId && startsAt !== null
        ? {
            ...baseOf(type, envelope),
            ...scope,
            planId,
            startsAtServerMonoMs: startsAt as ServerMonoMs,
          }
        : null;
    }
    case "attempt_ack": {
      const scope = readBattleScope(raw, errors);
      const attemptId = readId(raw, "attemptId", errors);
      if (
        typeof raw.status !== "string" ||
        !ATTEMPT_ACK_STATUS.has(raw.status)
      ) {
        errors.push({ code: "INVALID_MESSAGE", path: "status" });
      }
      return scope &&
        attemptId &&
        typeof raw.status === "string" &&
        ATTEMPT_ACK_STATUS.has(raw.status)
        ? {
            ...baseOf(type, envelope),
            ...scope,
            attemptId: attemptId as AttemptId,
            status: raw.status as "accepted" | "duplicate",
          }
        : null;
    }
    case "note_judged":
      return readNoteJudged(raw, envelope, errors);

    case "round_resolved": {
      const scope = readBattleScope(raw, errors);
      const result = isRecord(raw.result) ? raw.result : null;
      if (!result) {
        errors.push({ code: "INVALID_MESSAGE", path: "result" });
        return null;
      }
      const damage = readFinite(result, "damage", "result.", errors);
      const hpAfter = readFinite(result, "hpAfter", "result.", errors);
      const resultId = readId(result, "resultId", errors);
      if (!Array.isArray(result.scores)) {
        errors.push({ code: "INVALID_MESSAGE", path: "result.scores" });
      }
      const scores = readResolvedScores(result.scores, errors);
      const comboStreak =
        result.comboStreak === undefined
          ? undefined
          : readInteger(result, "comboStreak", errors);
      const damageMultiplier =
        result.damageMultiplier === undefined
          ? undefined
          : readFinite(result, "damageMultiplier", "result.", errors);
      const syncBonus = readOptionalBoolean(
        result,
        "syncBonus",
        "result.",
        errors
      );
      return scope &&
        damage !== null &&
        hpAfter !== null &&
        resultId &&
        Array.isArray(result.scores) &&
        comboStreak !== null &&
        damageMultiplier !== null &&
        syncBonus !== null
        ? {
            ...baseOf(type, envelope),
            ...scope,
            result: {
              ...(comboStreak === undefined ? {} : { comboStreak }),
              damage,
              ...(damageMultiplier === undefined ? {} : { damageMultiplier }),
              hpAfter,
              resultId,
              scores,
              ...(syncBonus === undefined ? {} : { syncBonus }),
            },
          }
        : null;
    }
    case "battle_ended": {
      const battleId = readId(raw, "battleId", errors);
      const epoch = readInteger(raw, "epoch", errors);
      const { reason } = raw;
      if (typeof reason !== "string" || !BATTLE_END_REASONS.has(reason)) {
        errors.push({ code: "INVALID_MESSAGE", path: "reason" });
      }
      return battleId &&
        epoch !== null &&
        typeof reason === "string" &&
        BATTLE_END_REASONS.has(reason)
        ? {
            ...baseOf(type, envelope),
            battleId: battleId as BattleId,
            epoch,
            reason: reason as BattleEndedMessage["reason"],
          }
        : null;
    }
    case "error": {
      const code = readString(raw, "code", errors);
      return code ? { ...baseOf(type, envelope), code } : null;
    }
    default:
      return null;
  }
}

/**
 * メッセージを検証する。未知フィールドは結果に含めない（得点やsoundMapを
 * クライアントが送ってもサーバー採点に影響しない）。
 */
function readResolvedScores(
  value: unknown,
  errors: ProtocolError[]
): readonly {
  readonly counts: {
    readonly close: number;
    readonly extra: number;
    readonly miss: number;
    readonly perfect: number;
  };
  readonly playerId: PlayerId;
  readonly score: number;
}[] {
  if (!Array.isArray(value)) {
    errors.push({ code: "INVALID_MESSAGE", path: "result.scores" });
    return [];
  }
  return value.flatMap((entry, index) => {
    if (!isRecord(entry)) {
      errors.push({
        code: "INVALID_MESSAGE",
        path: `result.scores[${index}]`,
      });
      return [];
    }
    const playerId = readId(entry, "playerId", errors);
    const counts = isRecord(entry.counts)
      ? {
          close: Number(entry.counts.close),
          extra: Number(entry.counts.extra),
          miss: Number(entry.counts.miss),
          perfect: Number(entry.counts.perfect),
        }
      : null;
    if (
      !(
        counts &&
        [counts.close, counts.extra, counts.miss, counts.perfect].every(
          (count) => Number.isFinite(count) && count >= 0
        )
      )
    ) {
      errors.push({
        code: "INVALID_MESSAGE",
        path: `result.scores[${index}].counts`,
      });
    }
    const { score } = entry;
    if (typeof score !== "number" || !Number.isFinite(score)) {
      errors.push({
        code: "INVALID_MESSAGE",
        path: `result.scores[${index}].score`,
      });
      return [];
    }
    return playerId && counts
      ? [{ counts, playerId: playerId as PlayerId, score }]
      : [];
  });
}

function readNoteJudged(
  raw: Record<string, unknown>,
  envelope: unknown,
  errors: ProtocolError[]
): ProtocolMessage | null {
  const scope = readBattleScope(raw, errors);
  const eventId = readId(raw, "eventId", errors);
  const playerId = readId(raw, "playerId", errors);
  const { verdict } = raw;
  if (verdict !== "perfect" && verdict !== "close" && verdict !== "miss") {
    errors.push({ code: "INVALID_MESSAGE", path: "verdict" });
  }
  const inputSequence = readFinite(raw, "inputSequence", "", errors);
  const serverMonoMs = readFinite(raw, "serverMonoMs", "", errors);
  const occurredAtServerMonoMs = readFinite(
    raw,
    "occurredAtServerMonoMs",
    "",
    errors
  );
  return scope &&
    eventId &&
    playerId &&
    (verdict === "perfect" || verdict === "close" || verdict === "miss") &&
    inputSequence !== null &&
    serverMonoMs !== null &&
    occurredAtServerMonoMs !== null
    ? {
        ...baseOf("note_judged", envelope as never),
        ...scope,
        eventId,
        inputSequence,
        occurredAtServerMonoMs: occurredAtServerMonoMs as ServerMonoMs,
        playerId: playerId as PlayerId,
        serverMonoMs: serverMonoMs as ServerMonoMs,
        verdict,
      }
    : null;
}

export function validateMessage(
  input: unknown,
  options: ValidateOptions = {}
): ValidationResult<ProtocolMessage> {
  if (!isRecord(input)) {
    return fail([{ code: "INVALID_MESSAGE", path: "$" }]);
  }
  const size = options.sizeBytes ?? utf8Length(JSON.stringify(input));
  if (size > MAX_MESSAGE_BYTES) {
    return fail([{ code: "MESSAGE_TOO_LARGE", path: "size" }]);
  }

  const errors: ProtocolError[] = [];
  const envelope = readEnvelope(input, errors);
  const { type } = input;
  if (typeof type !== "string" || !MESSAGE_TYPE_SET.has(type)) {
    return fail([...errors, { code: "UNKNOWN_MESSAGE_TYPE", path: "type" }]);
  }
  if (!envelope) {
    return fail(errors);
  }

  const message = validateBody(
    input,
    type as ProtocolMessageType,
    envelope,
    errors
  );
  if (!message || errors.length > 0) {
    return fail(errors);
  }
  return { ok: true, value: message };
}
