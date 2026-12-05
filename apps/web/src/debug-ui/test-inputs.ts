import type { PlayedNote } from "@morse/application";

/** テスト入力の生成に使う譜面の単位情報。 */
export interface TestNoteUnits {
  readonly durationUnits: number;
  readonly startUnits: number;
}

/** 仮UIの採点テスト操作。 */
export type ScoringScenario =
  | "exact"
  | "offset100"
  | "missing"
  | "empty"
  | "extra";

export const SCORING_SCENARIOS: readonly {
  readonly id: ScoringScenario;
  readonly label: string;
}[] = [
  { id: "exact", label: "正解入力" },
  { id: "offset100", label: "開始+100msズレ" },
  { id: "missing", label: "1音抜け" },
  { id: "empty", label: "空入力" },
  { id: "extra", label: "余分な入力" },
];

const UNITS_PER_BEAT = 4;
const OFFSET_MS = 100;

function unitMs(bpm: number): number {
  return 60_000 / bpm / UNITS_PER_BEAT;
}

/**
 * 5種類のテスト演奏を作る。製品の入力経路（T16）とは共有しない。
 * 出題譜面の単位からmsへ変換するだけで、採点は行わない。
 */
export function createScoringTestInputs(
  notes: readonly TestNoteUnits[],
  bpm: number
): Record<ScoringScenario, readonly PlayedNote[]> {
  const unit = unitMs(bpm);
  const exact: PlayedNote[] = notes.map((note) => ({
    durationMs: note.durationUnits * unit,
    startMs: note.startUnits * unit,
  }));
  const last = exact.at(-1);
  const afterLastMs = last ? last.startMs + last.durationMs : 0;

  return {
    empty: [],
    exact,
    extra: [
      ...exact,
      { durationMs: unit, startMs: afterLastMs + OFFSET_MS * 5 },
    ],
    missing: exact.filter((_, index) => index !== 2),
    offset100: exact.map((note) => ({
      ...note,
      startMs: note.startMs + OFFSET_MS,
    })),
  };
}
