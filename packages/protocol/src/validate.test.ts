import { describe, expect, it } from "vitest";

import type { ProtocolMessageType } from "./messages.ts";
import { validateMessage } from "./validate.ts";

const ENVELOPE = {
  connectionSessionId: "sess-1",
  messageId: "msg-1",
  protocolVersion: "1" as const,
};
const SCOPE = { battleId: "battle-1", epoch: 1, roundId: "round-1" };
const ACCOMPANIMENT = {
  bars: 2,
  beats: [
    { atUnits: 0, role: "countIn" },
    { atUnits: 4, role: "accent" },
    { atUnits: 8, role: "weak" },
  ],
  meter: { beatUnit: 4, beatsPerBar: 4 },
  startsAtServerMonoMs: 1000,
};
const PLAN = {
  accompaniment: ACCOMPANIMENT,
  assignments: [
    {
      assignmentId: "assign-1",
      exampleEndsAtUnits: 32,
      exampleStartsAtUnits: 0,
      patternId: "w001",
      playerId: "player-1",
      questionId: "w001",
    },
  ],
  bpm: 120,
  configVersion: "cfg-1",
  epoch: 1,
  roundId: "round-1",
  schedule: { endsAtServerMonoMs: 5000, startsAtServerMonoMs: 2000 },
};

const FIXTURES = {
  attempt_ack: {
    ...ENVELOPE,
    ...SCOPE,
    attemptId: "attempt-1",
    status: "accepted",
    type: "attempt_ack",
  },
  audio_plan_ready: {
    ...ENVELOPE,
    ...SCOPE,
    planId: "plan-1",
    ready: true,
    type: "audio_plan_ready",
  },
  audio_ready: { ...ENVELOPE, audioReady: true, type: "audio_ready" },
  battle_ended: {
    ...ENVELOPE,
    battleId: "battle-1",
    epoch: 1,
    reason: "host_disconnected",
    type: "battle_ended",
  },
  clock_probe: { ...ENVELOPE, clientMonoMs: 100, type: "clock_probe" },
  clock_reply: {
    ...ENVELOPE,
    clientMonoMs: 100,
    replyToMessageId: "msg-0",
    serverMonoMs: 200,
    type: "clock_reply",
  },
  create_room: { ...ENVELOPE, type: "create_room" },
  error: { ...ENVELOPE, code: "INVALID_PHASE", type: "error" },
  joined: {
    ...ENVELOPE,
    playerId: "player-1",
    role: "participant",
    roomId: "ROOM1",
    type: "joined",
  },
  join_room: {
    ...ENVELOPE,
    avatarShape: "square",
    displayName: "あおい",
    roomCode: "ROOM1",
    type: "join_room",
  },
  leave_room: { ...ENVELOPE, type: "leave_room" },
  ready: { ...ENVELOPE, type: "ready" },
  room_snapshot: { ...ENVELOPE, snapshot: { hp: 1000 }, type: "room_snapshot" },
  round_plan: { ...ENVELOPE, plan: PLAN, type: "round_plan" },
  round_plan_ready: {
    ...ENVELOPE,
    ...SCOPE,
    planId: "plan-1",
    type: "round_plan_ready",
  },
  round_resolved: {
    ...ENVELOPE,
    ...SCOPE,
    result: {
      damage: 50,
      hpAfter: 950,
      resultId: "result-1",
      scores: [
        {
          counts: { close: 0, extra: 0, miss: 0, perfect: 10 },
          playerId: "player-1",
          score: 100,
        },
      ],
    },
    type: "round_resolved",
  },
  note_judged: {
    ...ENVELOPE,
    ...SCOPE,
    eventId: "note-1",
    inputSequence: 1,
    occurredAtServerMonoMs: 1500,
    playerId: "player-1",
    serverMonoMs: 1500,
    type: "note_judged",
    verdict: "perfect",
  },
  schedule_committed: {
    ...ENVELOPE,
    ...SCOPE,
    planId: "plan-1",
    startsAtServerMonoMs: 2000,
    type: "schedule_committed",
  },
  start_battle: { ...ENVELOPE, type: "start_battle" },
  submit_attempt: {
    ...ENVELOPE,
    ...SCOPE,
    attemptId: "attempt-1",
    inputs: [
      { kind: "press", occurredAtClientMonoMs: 100, sequence: 0 },
      { kind: "release", occurredAtClientMonoMs: 200, sequence: 1 },
    ],
    type: "submit_attempt",
  },
  runtime_fault: { ...ENVELOPE, code: "AUDIO_STOPPED", type: "runtime_fault" },
} satisfies Record<ProtocolMessageType, Record<string, unknown>>;

describe("プロトコルメッセージの検証", () => {
  it("全21種の最小有効形が通り、往復で同じ内容になる", () => {
    expect(Object.keys(FIXTURES)).toHaveLength(21);
    for (const [type, fixture] of Object.entries(FIXTURES)) {
      const result = validateMessage(fixture);
      expect(result.ok, type).toBe(true);
      if (result.ok) {
        expect(result.value, type).toEqual(fixture);
      }
    }
  });

  it("メッセージサイズ上限ちょうどは通り、+1バイトで拒否", () => {
    const fixture = FIXTURES.create_room;
    expect(validateMessage(fixture, { sizeBytes: 65_536 }).ok).toBe(true);
    expect(validateMessage(fixture, { sizeBytes: 65_537 })).toEqual({
      errors: [{ code: "MESSAGE_TOO_LARGE", path: "size" }],
      ok: false,
    });
  });

  it("入力件数は上限ちょうどで通り、上限+1で TOO_MANY_INPUTS", () => {
    const inputs = Array.from({ length: 512 }, (_, index) => ({
      kind: "press" as const,
      occurredAtClientMonoMs: index,
      sequence: index,
    }));
    const ok = validateMessage({
      ...FIXTURES.submit_attempt,
      inputs,
    });
    expect(ok.ok).toBe(true);

    const tooMany = validateMessage({
      ...FIXTURES.submit_attempt,
      inputs: [
        ...inputs,
        { kind: "release", occurredAtClientMonoMs: 513, sequence: 512 },
      ],
    });
    expect(tooMany.ok).toBe(false);
    if (!tooMany.ok) {
      expect(tooMany.errors).toContainEqual({
        code: "TOO_MANY_INPUTS",
        path: "inputs",
      });
    }
  });

  it("NaN/Infinity・負/重複/逆順sequence・未知種別・欠損epochを拒否する", () => {
    const nan = validateMessage({
      ...FIXTURES.clock_probe,
      clientMonoMs: Number.NaN,
    });
    const infinity = validateMessage({
      ...FIXTURES.clock_reply,
      serverMonoMs: Number.POSITIVE_INFINITY,
    });
    const negative = validateMessage({
      ...FIXTURES.submit_attempt,
      inputs: [{ kind: "press", occurredAtClientMonoMs: 1, sequence: -1 }],
    });
    const duplicate = validateMessage({
      ...FIXTURES.submit_attempt,
      inputs: [
        { kind: "press", occurredAtClientMonoMs: 1, sequence: 1 },
        { kind: "release", occurredAtClientMonoMs: 2, sequence: 1 },
      ],
    });
    const unknown = validateMessage({
      ...FIXTURES.create_room,
      type: "unknown_type",
    });
    const missingEpoch = validateMessage({
      ...FIXTURES.submit_attempt,
      epoch: undefined,
    });

    expect(nan.ok).toBe(false);
    expect(infinity.ok).toBe(false);
    expect(negative.ok).toBe(false);
    expect(duplicate.ok).toBe(false);
    expect(unknown).toEqual({
      errors: [{ code: "UNKNOWN_MESSAGE_TYPE", path: "type" }],
      ok: false,
    });
    expect(missingEpoch.ok).toBe(false);
    if (!negative.ok) {
      expect(negative.errors).toContainEqual({
        code: "INVALID_SEQUENCE",
        path: "inputs[0].sequence",
      });
    }
  });

  it("伴奏の未知役割・逆行・4/4以外を INVALID_ACCOMPANIMENT で拒否する", () => {
    const unknownRole = validateMessage({
      ...FIXTURES.round_plan,
      plan: {
        ...PLAN,
        accompaniment: {
          ...ACCOMPANIMENT,
          beats: [{ atUnits: 0, role: "bell" }],
        },
      },
    });
    const reversed = validateMessage({
      ...FIXTURES.round_plan,
      plan: {
        ...PLAN,
        accompaniment: {
          ...ACCOMPANIMENT,
          beats: [
            { atUnits: 8, role: "accent" },
            { atUnits: 4, role: "weak" },
          ],
        },
      },
    });
    const meter = validateMessage({
      ...FIXTURES.round_plan,
      plan: {
        ...PLAN,
        accompaniment: {
          ...ACCOMPANIMENT,
          meter: { beatUnit: 4, beatsPerBar: 3 },
        },
      },
    });

    for (const result of [unknownRole, reversed, meter]) {
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(
          result.errors.some((error) => error.code === "INVALID_ACCOMPANIMENT")
        ).toBe(true);
      }
    }
  });

  it("BattleEnded の理由は2値だけ", () => {
    for (const reason of [
      "all_players_disconnected",
      "host_disconnected",
    ] as const) {
      expect(validateMessage({ ...FIXTURES.battle_ended, reason }).ok).toBe(
        true
      );
    }
    expect(
      validateMessage({ ...FIXTURES.battle_ended, reason: "timeout" }).ok
    ).toBe(false);
  });

  it("未知フィールド（score/soundMap/音源パス）は結果に含めない", () => {
    const result = validateMessage({
      ...FIXTURES.submit_attempt,
      inputs: [
        {
          kind: "press",
          occurredAtClientMonoMs: 1,
          sequence: 0,
          score: 100,
          soundMap: { accent: "x" },
          soundPath: "/sounds/a.wav",
        },
      ],
      score: 100,
      soundMap: { accent: "x" },
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).not.toHaveProperty("score");
      expect(result.value).not.toHaveProperty("soundMap");
      const inputs = (result.value as { inputs?: unknown[] }).inputs ?? [];
      expect(inputs[0]).not.toHaveProperty("score");
    }
  });

  it("同じ messageId の再送は弾かない（重複排除はT22）", () => {
    const first = validateMessage(FIXTURES.create_room);
    const second = validateMessage(FIXTURES.create_room);
    expect(first.ok && second.ok).toBe(true);
  });

  it("round_resolved の任意コンボ・シンクロ項目を保持し不正型を拒否する", () => {
    const withBonus = {
      ...FIXTURES.round_resolved,
      result: {
        ...FIXTURES.round_resolved.result,
        comboStreak: 3,
        damageMultiplier: 1.38,
        syncBonus: true,
      },
    };
    const valid = validateMessage(withBonus);
    expect(valid.ok).toBe(true);
    if (valid.ok && valid.value.type === "round_resolved") {
      expect(valid.value.result).toEqual(withBonus.result);
    }

    const badCombo = validateMessage({
      ...FIXTURES.round_resolved,
      result: {
        ...FIXTURES.round_resolved.result,
        comboStreak: -1,
      },
    });
    expect(badCombo.ok).toBe(false);

    const badSync = validateMessage({
      ...FIXTURES.round_resolved,
      result: {
        ...FIXTURES.round_resolved.result,
        syncBonus: "yes",
      },
    });
    expect(badSync.ok).toBe(false);
  });
});

describe("displayNameの正規化と検証", () => {
  const base = {
    ...ENVELOPE,
    avatarShape: "square",
    roomCode: "ROOM1",
    type: "join_room",
  };

  it("avatarShapeが欠損・未知ならINVALID_AVATARで拒否する", () => {
    const { avatarShape: _avatarShape, ...missing } = FIXTURES.join_room;
    expect(validateMessage(missing).ok).toBe(false);
    expect(validateMessage({ ...missing, avatarShape: "star" })).toEqual({
      errors: [{ code: "INVALID_AVATAR", path: "avatarShape" }],
      ok: false,
    });
  });

  it("NFKC・trimして1〜12コードポイントを受理する", () => {
    const full = validateMessage({ ...base, displayName: "  ＡＯＩ  " });
    expect(full.ok).toBe(true);
    if (full.ok && full.value.type === "join_room") {
      expect(full.value.displayName).toBe("AOI");
    }

    expect(validateMessage({ ...base, displayName: "あ" }).ok).toBe(true);
    expect(validateMessage({ ...base, displayName: "あ".repeat(12) }).ok).toBe(
      true
    );
    expect(validateMessage({ ...base, displayName: "あ".repeat(13) })).toEqual({
      errors: [{ code: "INVALID_NAME", path: "displayName" }],
      ok: false,
    });
  });

  it("サロゲートペアはコードポイント数で判定する", () => {
    expect(validateMessage({ ...base, displayName: "🎉".repeat(12) }).ok).toBe(
      true
    );
    expect(validateMessage({ ...base, displayName: "🎉".repeat(13) }).ok).toBe(
      false
    );
  });

  it("空・空白のみ・制御文字・双方向制御文字を拒否する", () => {
    for (const displayName of [
      "",
      "   ",
      "あ\nい",
      "あ\tい",
      "あ\u0007い",
      "あ\u202Eい",
      "あ\u2066い",
    ]) {
      const result = validateMessage({ ...base, displayName });
      expect(result.ok, displayName).toBe(false);
      if (!result.ok) {
        expect(result.errors[0]?.code).toBe("INVALID_NAME");
      }
    }
  });

  it("displayName欠落はINVALID_NAME", () => {
    expect(validateMessage(base)).toEqual({
      errors: [{ code: "INVALID_NAME", path: "displayName" }],
      ok: false,
    });
  });
});
