import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { ScoringResult } from "@morse/application";
import { createPrototypeCompatibleScoringPolicy } from "@morse/application";
import { createPattern } from "@morse/content";
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";

import ScoringPanel from "./ScoringPanel.svelte";
import { createScoringTestInputs, SCORING_SCENARIOS } from "./test-inputs.js";

const DEBUG_UI_DIR = fileURLToPath(new URL(".", import.meta.url));
const DOMAIN_IMPORT = /@morse\/domain/u;
const SCORING_PATH = /\/scoring\//u;
const SCORING_FUNCTION = /scorePerformance|createPattern/u;
const REPO_ROOT = fileURLToPath(new URL("../../../../", import.meta.url));

function resultOf(
  score: number,
  perfect: number,
  close: number,
  miss: number,
  extra: number
) {
  return {
    ok: true as const,
    score: {
      close,
      extra,
      judgments: [
        { inputIndex: 0, noteIndex: 0, verdict: "perfect" as const },
        { inputIndex: 1, noteIndex: 1, verdict: "close" as const },
        { inputIndex: null, noteIndex: 2, verdict: "miss" as const },
      ],
      miss,
      perfect,
      score,
    },
  };
}

function renderPanel(result: ScoringResult | null, selected: string | null) {
  const { body } = render(ScoringPanel, {
    props: {
      onSelect: () => undefined,
      result,
      scenarios: SCORING_SCENARIOS,
      selected: selected as never,
    },
  });
  return body;
}

describe("ScoringPanel", () => {
  it("5種類のテスト入力を選べる", () => {
    const body = renderPanel(null, null);

    expect(SCORING_SCENARIOS).toHaveLength(5);
    for (const scenario of SCORING_SCENARIOS) {
      expect(body).toContain(scenario.label);
    }
  });

  it("Policyの得点と判定をそのまま表示する", () => {
    const body = renderPanel(resultOf(83, 2, 1, 0, 0), "exact");

    expect(body).toContain("83");
    expect(body).toContain("perfect");
    expect(body).toContain("close");
    expect(body).toContain("miss");
  });

  it("エラー時はコードだけを表示する", () => {
    const body = renderPanel({ error: "EMPTY_PATTERN", ok: false }, "exact");

    expect(body).toContain("EMPTY_PATTERN");
  });

  it("debug-ui は採点関数・domain internal を import しない", () => {
    const files = readdirSync(DEBUG_UI_DIR).filter(
      (entry) => entry.endsWith(".ts") || entry.endsWith(".svelte")
    );

    for (const file of files) {
      if (file.endsWith(".test.ts")) {
        continue;
      }
      const source = readFileSync(join(DEBUG_UI_DIR, file), "utf8");
      expect(source, file).not.toMatch(DOMAIN_IMPORT);
      expect(source, file).not.toMatch(SCORING_PATH);
      expect(source, file).not.toMatch(SCORING_FUNCTION);
    }

    const appSource = readFileSync(
      join(REPO_ROOT, "apps/web/src/App.svelte"),
      "utf8"
    );
    expect(appSource).not.toMatch(DOMAIN_IMPORT);
  });
});

describe("テスト入力と採点Policyの対応", () => {
  const policy = createPrototypeCompatibleScoringPolicy();
  const TIMING = { barUnits: 16, bpm: 120, minimumFrameUnits: 32 };
  const WINDOWS = { closeWindowMs: 100, perfectWindowMs: 50 };

  function scoreScenario(reading: string) {
    const pattern = createPattern(reading, TIMING);
    if (!pattern.ok) {
      throw new Error("テスト譜面を作れません");
    }
    const inputs = createScoringTestInputs(pattern.pattern.notes, 120);
    const scoreOf = (scenario: keyof typeof inputs) => {
      const result = policy.score({
        pattern: pattern.pattern,
        played: inputs[scenario],
        timing: { bpm: 120, windows: WINDOWS },
      });
      if (!result.ok) {
        throw new Error("採点できません");
      }
      return result.score;
    };
    return { scoreOf, noteCount: pattern.pattern.notes.length };
  }

  it("4音の語で正解100・100msズレ50・1音抜け75・空入力0", () => {
    const { scoreOf, noteCount } = scoreScenario("は");

    expect(noteCount).toBe(4);
    expect(scoreOf("exact").score).toBe(100);
    expect(scoreOf("offset100").score).toBe(50);
    expect(scoreOf("offset100").close).toBe(4);
    expect(scoreOf("missing").score).toBe(75);
    expect(scoreOf("missing").miss).toBe(1);
    expect(scoreOf("empty").score).toBe(0);
  });

  it("余分な入力はextra件数を表示し、得点は0未満にならない", () => {
    const { scoreOf } = scoreScenario("は");
    const extra = scoreOf("extra");
    const body = renderPanel({ ok: true, score: extra }, "extra");

    expect(extra.extra).toBe(1);
    expect(extra.score).toBe(91);
    expect(body).toContain("extra 1");
  });

  it("3音で2perfect+1closeは83点（round仕様）", () => {
    const pattern = createPattern("よむ", TIMING);
    if (!pattern.ok) {
      throw new Error("テスト譜面を作れません");
    }
    const inputs = createScoringTestInputs(pattern.pattern.notes, 120);
    const played = inputs.exact.map((note, index) =>
      index === 1 ? { ...note, startMs: note.startMs + 100 } : note
    );
    const result = policy.score({
      pattern: pattern.pattern,
      played,
      timing: { bpm: 120, windows: WINDOWS },
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.score.perfect).toBe(2);
      expect(result.score.close).toBe(1);
      expect(result.score.score).toBe(83);
    }
  });
});
