import { describe, expect, it } from "vitest";

import {
  damageText,
  resultLabel,
  sceneOf,
  startReasonText,
  verdictSummary,
} from "./host-view.js";

describe("ホスト画面の段階", () => {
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
    expect(damageText(null, null)).toBe("");
  });

  it("判定回数の要約はミス・余分・おしいで色を決める", () => {
    expect(verdictSummary({ close: 0, extra: 0, miss: 0, perfect: 10 })).toBe(
      "perfect"
    );
    expect(verdictSummary({ close: 2, extra: 0, miss: 0, perfect: 8 })).toBe(
      "close"
    );
    expect(verdictSummary({ close: 0, extra: 1, miss: 0, perfect: 9 })).toBe(
      "miss"
    );
  });
});
