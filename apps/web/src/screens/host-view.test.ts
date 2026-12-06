import type { GameView } from "@morse/application";
import { createFixtureClient } from "@morse/application";
import { describe, expect, it } from "vitest";

import {
  aggregateCounts,
  beatIndexOf,
  countInDigitOf,
  damageText,
  resultLabel,
  roundCounterText,
  sceneOf,
  startReasonText,
  summaryText,
  timedSceneOf,
  turnBadgeOf,
  verdictSummary,
} from "./host-view.js";

describe("ホスト画面の段階", () => {
  it("フェーズ通知が遅れても音声と同じ時刻でお手本・入力を描画する", () => {
    const view = {
      ...createFixtureClient().getSnapshot(),
      phase: "count_in",
      round: {
        bpm: 120,
        example: { frameUnits: 32 },
        inputWindow: { startsAtServerMonoMs: 7000, endsAtServerMonoMs: 11_000 },
      },
    } as GameView;
    expect(timedSceneOf(view, 2999)).toBe("count_in");
    expect(timedSceneOf(view, 3000)).toBe("example");
    expect(timedSceneOf(view, 7000)).toBe("perform");
    expect(timedSceneOf(view, 11_000)).toBe("collect");
    expect(timedSceneOf({ ...view, phase: "ended" }, 7000)).toBe("ended");
  });
  it("フェーズをH1〜H6の場面へ割り当てる", () => {
    expect(sceneOf("lobby")).toBe("lobby");
    expect(sceneOf("prepare")).toBe("entry");
    expect(sceneOf("count_in")).toBe("count_in");
    expect(sceneOf("example")).toBe("example");
    expect(sceneOf("perform")).toBe("perform");
    expect(sceneOf("collect")).toBe("collect");
    expect(sceneOf("resolve")).toBe("attack");
    expect(sceneOf("ended")).toBe("ended");
  });

  it("開始できない理由を24px用の文言にする", () => {
    expect(startReasonText("NOT_ENOUGH_PLAYERS", 0)).toBe("参加者0人");
    expect(startReasonText("NOT_READY", 2)).toBe("準備待ち");
    expect(startReasonText("AUDIO_UNAVAILABLE", 2)).toBe(
      "音声を開始できません"
    );
    expect(startReasonText(undefined, 2)).toBe("");
  });

  it("勝敗とダメージの表示", () => {
    expect(resultLabel("won", false)).toBe("CLEAR");
    expect(resultLabel("lost", false)).toBe("FAILED");
    expect(resultLabel(null, false)).toBe("ENDED");
    expect(resultLabel("lost", true)).toBe("DISCONNECTED");
    expect(damageText(72, 2)).toBe("ダメージ 72（2人平均）");
    expect(damageText(72, null)).toBe("ダメージ 72");
    expect(damageText(null, null)).toBe("");
    expect(
      damageText(72, 2, {
        comboStreak: 1,
        damageMultiplier: 1,
        syncBonus: false,
      })
    ).toBe("ダメージ 72（2人平均）");
    expect(
      damageText(124, 2, {
        comboStreak: 4,
        damageMultiplier: 1.3,
        syncBonus: true,
      })
    ).toBe("ダメージ 124！（4コンボ ×1.3・シンクロ！）");
    expect(
      damageText(130, 1, {
        comboStreak: 4,
        damageMultiplier: 1.3,
        syncBonus: false,
      })
    ).toBe("ダメージ 130！（4コンボ ×1.3）");
    expect(
      damageText(115, 2, {
        comboStreak: 1,
        damageMultiplier: 1.15,
        syncBonus: true,
      })
    ).toBe("ダメージ 115！（×1.15・シンクロ！）");
    expect(damageText(115, 2, { syncBonus: true })).toBe(
      "ダメージ 115！（シンクロ！）"
    );
  });

  it("判定回数の要約はミス・余分・おしい・全0回で色を決める", () => {
    expect(verdictSummary({ close: 0, extra: 0, miss: 0, perfect: 10 })).toBe(
      "perfect"
    );
    expect(verdictSummary({ close: 2, extra: 0, miss: 0, perfect: 8 })).toBe(
      "close"
    );
    expect(verdictSummary({ close: 0, extra: 1, miss: 0, perfect: 9 })).toBe(
      "miss"
    );
    expect(verdictSummary({ close: 0, extra: 0, miss: 0, perfect: 0 })).toBe(
      "miss"
    );
  });

  it("全参加者の判定回数を合算し、余分があるときだけ文言へ含める", () => {
    expect(aggregateCounts([])).toBeNull();
    const total = aggregateCounts([
      { counts: { close: 1, extra: 0, miss: 2, perfect: 5 } },
      { counts: { close: 2, extra: 1, miss: 0, perfect: 4 } },
    ]);
    expect(total).toEqual({ close: 3, extra: 1, miss: 2, perfect: 9 });
    expect(summaryText({ close: 3, extra: 1, miss: 2, perfect: 9 })).toBe(
      "9ぴったり / 3おしい / 2ミス / 1余分"
    );
    expect(summaryText({ close: 1, extra: 0, miss: 0, perfect: 5 })).toBe(
      "5ぴったり / 1おしい / 0ミス"
    );
  });

  it("ターン表示と問題数カウンターを返す", () => {
    expect(turnBadgeOf("count_in", false)).toEqual({
      label: "準備！",
      tone: "neutral",
    });
    expect(turnBadgeOf("example", false)).toEqual({
      label: "お手本 — きいてね",
      tone: "example",
    });
    expect(turnBadgeOf("perform", false)).toEqual({
      label: "みんなの番！",
      tone: "perform",
    });
    expect(turnBadgeOf("collect", false)).toEqual({
      label: "集計中…",
      tone: "neutral",
    });
    expect(turnBadgeOf("count_in", true)).toEqual({
      label: "こうげき！",
      tone: "attack",
    });
    expect(roundCounterText(0, 20)).toBe("第 1 / 20 問");
    expect(roundCounterText(19, 20)).toBe("第 20 / 20 問");
    expect(roundCounterText(20, 20)).toBe("第 20 / 20 問");
    expect(roundCounterText(undefined, undefined)).toBe("第 1 / 20 問");
  });

  it("count_inの4拍カウントダウンと拍位置をお手本開始時刻に同期する", () => {
    const view = {
      ...createFixtureClient().getSnapshot(),
      phase: "count_in",
      round: {
        bpm: 120,
        example: { frameUnits: 32 },
        inputWindow: { startsAtServerMonoMs: 7000, endsAtServerMonoMs: 11_000 },
      },
    } as GameView;
    // exampleStartMs = 7000 - 32 * 125 = 3000, countInStartMs = 3000 - 4 * 500 = 1000
    expect(countInDigitOf(view, 999)).toBeNull();
    expect(countInDigitOf(view, 1000)).toBe(4);
    expect(countInDigitOf(view, 1499)).toBe(4);
    expect(countInDigitOf(view, 1500)).toBe(3);
    expect(countInDigitOf(view, 2000)).toBe(2);
    expect(countInDigitOf(view, 2500)).toBe(1);
    expect(countInDigitOf(view, 3000)).toBeNull();

    expect(beatIndexOf(view, 1000)).toBe(0);
    expect(beatIndexOf(view, 1500)).toBe(1);
    expect(beatIndexOf(view, 2000)).toBe(2);
    expect(beatIndexOf(view, 2500)).toBe(3);
    expect(beatIndexOf(view, 3000)).toBe(0);
    expect(beatIndexOf(view, 3500)).toBe(1);
  });
});
