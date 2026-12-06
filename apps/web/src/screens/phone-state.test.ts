import type { GameView } from "@morse/application";
import { describe, expect, it } from "vitest";

import {
  canPress,
  resultText,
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
    expect(waitText("host_disconnected")).toBe("ホストが切断されました");
    expect(waitText("rematch")).toBe("ホストが開始するまでお待ちください");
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
});
