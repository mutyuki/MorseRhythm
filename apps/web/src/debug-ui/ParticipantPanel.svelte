<script lang="ts">
  import type { GameView, ScoringResult } from "@morse/application";

  import type { DebugAssignmentInfo } from "../bootstrap/create-debug-client.js";
  import ScoringPanel from "./ScoringPanel.svelte";
  import {
    SCORING_SCENARIOS,
    type ScoringScenario,
  } from "./test-inputs.js";

  let {
    view,
    assignment,
    scoringResult,
    scoringSelected,
    onSelectScoring,
  }: {
    view: GameView;
    assignment: DebugAssignmentInfo | null;
    scoringResult: ScoringResult | null;
    scoringSelected: ScoringScenario | null;
    onSelectScoring: (scenario: ScoringScenario) => void;
  } = $props();
</script>

<section aria-labelledby="participant-heading" class="panel-section">
  <h2 class="panel-heading" id="participant-heading">
    参加者画面
    {#if view.isTestFixture}<span class="test-badge">テスト表示</span>{/if}
  </h2>
  <p class="panel-status">
    部屋: {view.roomId ?? "未参加（L-06で参加できます）"}
  </p>

  <div class="actions">
    <label>
      部屋コード
      <input aria-describedby="participant-hint" disabled placeholder="未入力" type="text" />
    </label>
    <button aria-describedby="participant-hint" disabled type="button">参加</button>
    <button aria-describedby="participant-hint" disabled type="button">準備完了</button>
    <button aria-describedby="participant-hint" disabled type="button">送信</button>
  </div>
  <p class="hint" id="participant-hint">
    参加・準備・送信は未実装のため押せません（L-06以降）。
  </p>

  <div class="actions">
    <button
      aria-describedby="participant-hint"
      class="press-button"
      disabled
      type="button"
    >
      押下（L-07で実装）
    </button>
  </div>

  <table>
    <caption>自分の割当（fixture のテスト値・読み取り専用）</caption>
    <tbody>
      <tr><th scope="row">自分の割当ID</th><td>{assignment?.assignmentId ?? "—"}</td></tr>
      <tr><th scope="row">お題</th><td>{assignment ? `${assignment.text}（${assignment.reading}）` : "—"}</td></tr>
      <tr><th scope="row">符号列</th><td class="hash">{assignment?.morse ?? "—"}</td></tr>
      <tr><th scope="row">演奏単位</th><td>{assignment?.units ?? "—"}</td></tr>
      <tr><th scope="row">演奏枠</th><td>{assignment?.frameUnits ?? "—"}</td></tr>
      <tr><th scope="row">難易度</th><td>{assignment?.difficulty ?? "—"}</td></tr>
      <tr>
        <th scope="row">10人模擬の割当</th>
        <td>
          {#if assignment}
            {assignment.playerCount}件 / 別ID {assignment.distinctAssignmentIds}件
          {:else}
            —
          {/if}
        </td>
      </tr>
      <tr><th scope="row">お手本 / 入力</th><td class="unimplemented">未実装（L-07）</td></tr>
      <tr><th scope="row">正解リズムバー</th><td class="unimplemented">未実装（L-07）</td></tr>
      <tr><th scope="row">自分の得点（100点満点）</th><td>—</td></tr>
      <tr><th scope="row">送信状況</th><td>—</td></tr>
      <tr><th scope="row">復帰後の次問参加待ち</th><td class="unimplemented">未実装（L-09）</td></tr>
    </tbody>
  </table>

  <ScoringPanel
    onSelect={onSelectScoring}
    result={scoringResult}
    scenarios={SCORING_SCENARIOS}
    selected={scoringSelected}
  />
</section>
