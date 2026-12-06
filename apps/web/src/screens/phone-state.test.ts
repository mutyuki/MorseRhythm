import type { GameView } from "@morse/application";
import { describe, expect, it } from "vitest";

import {
  buildNote,
  canPreArm,
  canPress,
  isInAppBrowser,
  parsePublicRoomCode,
  resultText,
  scoreTierOf,
  waitReasonOf,
  waitSubtext,
  waitText,
} from "./phone-state.js";

function view(overrides: Partial<GameView> = {}): GameView {
  return {
    availability: {
      acknowledgeResult: false,
      cancelInput: true,
      createRoom: false,
      enableHostAudio: false,
      joinRoom: false,
      leaveRoom: true,
      press: true,
      ready: false,
      release: true,
      startBattle: false,
      submitAttempt: true,
    },
    availabilityReasons: {},
    battleId: "b1" as GameView["battleId"],
    boss: { bossId: "boss", hp: 900, lastDamage: 100, maxHp: 1000 },
    connection: "online",
    diagnostics: {
      adapterErrors: [],
      clockOffsetMs: 0 as GameView["diagnostics"]["clockOffsetMs"],
      excludedReasons: [],
      receivedCount: 0,
      rttMs: 20,
      submitDeadlineServerMonoMs: null,
    },
    epoch: 1,
    input: { isAccepted: true, isHeld: false, recordedNoteCount: 0 },
    isTestFixture: false,
    outcome: null,
    phase: "perform",
    players: [
      {
        avatarShape: "square",
        connection: "online",
        displayName: "あおい",
        eligibleFromRound: 1,
        includedInRound: true,
        pendingNextRound: false,
        playerId: "p1" as GameView["players"][number]["playerId"],
        score: null,
        submission: "idle",
        totalScore: 0,
      },
    ],
    revision: 1,
    role: "participant",
    round: null,
    roundId: "r1" as GameView["roundId"],
    roomCode: "ROOM01",
    roomId: null,
    selfPlayerId: "p1" as GameView["selfPlayerId"],
    timing: {
      audioReadiness: "ready",
      nowServerMonoMs: 0 as GameView["timing"]["nowServerMonoMs"],
      phaseEndsAtServerMonoMs: 0 as GameView["timing"]["nowServerMonoMs"],
      phaseStartsAtServerMonoMs: 0 as GameView["timing"]["nowServerMonoMs"],
      syncQuality: "good",
    },
    ...overrides,
  };
}

describe("スマホ画面の状態", () => {
  it("待機文言を優先順に返す", () => {
    expect(waitReasonOf(view(), false)).toBe("wait");
    expect(waitReasonOf(view({ phase: "lobby" }), false)).toBe("wait");
    expect(
      waitReasonOf(
        view({
          phase: "lobby",
          players: view().players.map((player) => ({
            ...player,
            totalScore: 100,
          })),
        }),
        false
      )
    ).toBe("rematch");
    expect(waitReasonOf(view({ phase: "ended" }), false)).toBe("ended");
    expect(
      waitReasonOf(
        view({
          phase: "ended",
          players: view().players.map((player) => ({
            ...player,
            pendingNextRound: true,
          })),
        }),
        false
      )
    ).toBe("rematch");
    expect(waitReasonOf(view(), true)).toBe("host_disconnected");
    expect(waitReasonOf(view({ connection: "reconnecting" }), false)).toBe(
      "reconnecting"
    );
    expect(waitText("pending")).toBe("次の問題から参加します");
    expect(waitText("excluded")).toBe("今回は対象外です");
    expect(waitText("reconnecting")).toBe("通信が切れました");
    expect(waitText("host_disconnected")).toBe("ホストが切断されました");
    expect(waitText("rematch")).toBe("ホストが開始するまでお待ちください");
  });

  it("先行入力受付はexample・対象・online・inputWindowありのときだけ", () => {
    const round: NonNullable<GameView["round"]> = {
      accompaniment: {
        bars: 1,
        beats: [],
        startsAtServerMonoMs: 0 as GameView["timing"]["nowServerMonoMs"],
        timeSignature: { beatsPerBar: 4, beatUnit: 4 },
      },
      assignment: null,
      bpm: 120,
      completedRounds: 0,
      example: null,
      inputWindow: {
        endsAtServerMonoMs: 6000 as GameView["timing"]["nowServerMonoMs"],
        startsAtServerMonoMs: 2000 as GameView["timing"]["nowServerMonoMs"],
      },
      maxRounds: 5,
      showRhythmDuringInput: false,
    };

    expect(
      canPreArm(
        view({
          availability: {
            ...view().availability,
            press: false,
            submitAttempt: false,
          },
          phase: "example",
          round,
        })
      )
    ).toBe(true);
    expect(canPreArm(view({ phase: "example", round: null }))).toBe(false);
    expect(canPreArm(view({ phase: "perform", round }))).toBe(false);
    expect(canPreArm(view({ phase: "count_in", round }))).toBe(false);
    expect(
      canPreArm(view({ connection: "offline", phase: "example", round }))
    ).toBe(false);
    expect(
      canPreArm(
        view({
          phase: "example",
          players: view().players.map((player) => ({
            ...player,
            includedInRound: false,
          })),
          round,
        })
      )
    ).toBe(false);
    expect(
      canPreArm(
        view({
          phase: "example",
          players: view().players.map((player) => ({
            ...player,
            pendingNextRound: true,
          })),
          round,
        })
      )
    ).toBe(false);
    expect(
      canPreArm(
        view({
          phase: "example",
          players: view().players.map((player) => ({
            ...player,
            submission: "excluded",
          })),
          round,
        })
      )
    ).toBe(false);
  });

  it("アプリ内ブラウザUAを判定する", () => {
    expect(
      isInAppBrowser(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148 Safari Line/14.0.0"
      )
    ).toBe(true);
    expect(
      isInAppBrowser(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Instagram 300.0"
      )
    ).toBe(true);
    expect(
      isInAppBrowser(
        "Mozilla/5.0 (Linux; Android 14) [FBAN/FB4A;FBAV/420.0.0.0]"
      )
    ).toBe(true);
    expect(
      isInAppBrowser(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Twitter for iPhone"
      )
    ).toBe(true);
    expect(
      isInAppBrowser("Mozilla/5.0 (Linux; Android 14) MicroMessenger/8.0.40")
    ).toBe(true);
    expect(
      isInAppBrowser(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
      )
    ).toBe(false);
    expect(
      isInAppBrowser(
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36"
      )
    ).toBe(false);
  });

  it("P3はperform・対象・online・availabilityのときだけ", () => {
    expect(canPress(view())).toBe(true);
    expect(canPress(view({ phase: "example" }))).toBe(false);
    expect(canPress(view({ connection: "offline" }))).toBe(false);
    expect(
      canPress(
        view({
          availability: { ...view().availability, press: false },
        })
      )
    ).toBe(false);
  });

  it("終了表示はCLEAR/FAILED", () => {
    expect(resultText(view({ outcome: "won" }))).toBe("CLEAR");
    expect(resultText(view({ outcome: "lost" }))).toBe("FAILED");
  });

  it("待機フェーズに応じた補助文言を返す", () => {
    expect(waitSubtext(view({ phase: "count_in" }), "wait")).toBe(
      "もうすぐ始まるよ！"
    );
    expect(waitSubtext(view({ phase: "example" }), "wait")).toBe(
      "お手本をきいてね"
    );
    expect(waitSubtext(view({ phase: "collect" }), "wait")).toBe("集計中…");
    expect(waitSubtext(view({ phase: "lobby" }), "wait")).toBe(
      "ホストの開始を待っています"
    );
    expect(waitSubtext(view({ phase: "perform" }), "wait")).toBeNull();
    expect(waitSubtext(view({ phase: "lobby" }), "rematch")).toBeNull();
    expect(waitSubtext(null, "wait")).toBeNull();
  });

  it("スコアに応じたティアと色トークンを返す", () => {
    expect(scoreTierOf(100)).toEqual({
      colorVar: "var(--mr-judge-perfect)",
      id: "perfect",
      label: "PERFECT!!",
    });
    expect(scoreTierOf(99)).toEqual({
      colorVar: "var(--mr-hit)",
      id: "great",
      label: "GREAT!",
    });
    expect(scoreTierOf(80)).toEqual({
      colorVar: "var(--mr-hit)",
      id: "great",
      label: "GREAT!",
    });
    expect(scoreTierOf(79)).toEqual({
      colorVar: "var(--mr-player)",
      id: "nice",
      label: "NICE!",
    });
    expect(scoreTierOf(50)).toEqual({
      colorVar: "var(--mr-player)",
      id: "nice",
      label: "NICE!",
    });
    expect(scoreTierOf(49)).toEqual({
      colorVar: "var(--mr-wait)",
      id: "next",
      label: "NEXT!",
    });
    expect(scoreTierOf(0)).toEqual({
      colorVar: "var(--mr-wait)",
      id: "next",
      label: "NEXT!",
    });
    expect(scoreTierOf(null)).toEqual({
      colorVar: "var(--mr-wait)",
      id: "next",
      label: "NEXT!",
    });
  });

  it("押下ノートの上下クランプと大幅遅延ノートの破棄を行う", () => {
    // 通常範囲
    expect(buildNote(1250, 1400, 1000, 4000)).toEqual({
      durationMs: 150,
      startMs: 250,
    });
    // 先行入力の下限クランプ (-400ms)
    expect(buildNote(400, 600, 1000, 4000)).toEqual({
      durationMs: 200,
      startMs: -400,
    });
    // 軽微な遅延 (windowMs + 500 超、windowMs + 700 未満) は windowMs + 500 へクランプ
    expect(buildNote(5600, 5700, 1000, 4000)).toEqual({
      durationMs: 100,
      startMs: 4500,
    });
    // 大幅遅延 (>= windowMs + 700) はラウンド無効化を防ぐため破棄
    expect(buildNote(5700, 5800, 1000, 4000)).toBeNull();
    expect(buildNote(6500, 6600, 1000, 4000)).toBeNull();
    // 異常に長い durationMs も windowMs + 500 へ収める
    expect(buildNote(1000, 9000, 1000, 4000)).toEqual({
      durationMs: 4500,
      startMs: 0,
    });
    // windowMs 不明時は下限のみ適用
    expect(buildNote(1000, 1000, 1000, null)).toEqual({
      durationMs: 1,
      startMs: 0,
    });
  });

  it("/public-room 応答から有効な部屋コードだけを取り出す", () => {
    expect(parsePublicRoomCode({ roomCode: " ab12 " })).toBe("AB12");
    expect(parsePublicRoomCode({ roomCode: "ROOM_01-A" })).toBe("ROOM_01-A");
    expect(parsePublicRoomCode({ roomCode: "" })).toBeNull();
    expect(parsePublicRoomCode({ roomCode: null })).toBeNull();
    expect(parsePublicRoomCode({ roomCode: "TOO_LONG_CODE_999" })).toBeNull();
    expect(parsePublicRoomCode({ roomCode: "BAD CODE!" })).toBeNull();
    expect(parsePublicRoomCode(null)).toBeNull();
    expect(parsePublicRoomCode([])).toBeNull();
  });
});
