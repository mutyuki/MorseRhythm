<script lang="ts">
  import type { ScoringResult } from "@morse/application";

  import type { ScoringScenario } from "./test-inputs.js";

  let {
    scenarios,
    selected,
    result,
    onSelect,
  }: {
    scenarios: readonly { readonly id: ScoringScenario; readonly label: string }[];
    selected: ScoringScenario | null;
    result: ScoringResult | null;
    onSelect: (scenario: ScoringScenario) => void;
  } = $props();
</script>

<section aria-labelledby="scoring-heading" class="scoring-section">
  <h3 class="panel-heading" id="scoring-heading">採点テスト</h3>
  <p class="hint">
    テスト用の入力列を提出し、採点Policyの結果だけを表示します。判定幅や整列は表示しません。
  </p>

  <div class="actions">
    {#each scenarios as scenario (scenario.id)}
      <button
        aria-pressed={selected === scenario.id}
        onclick={() => onSelect(scenario.id)}
        type="button"
      >
        {scenario.label}
      </button>
    {/each}
  </div>

  {#if result}
    {#if result.ok}
      <p class="scoring-score">得点: {result.score.score} / 100</p>
      <p class="scoring-counts">
        perfect {result.score.perfect} / close {result.score.close} / miss {result.score.miss} / extra {result.score.extra}
      </p>
      <table>
        <caption>音ごとの判定（採点結果の写し）</caption>
        <thead>
          <tr>
            <th scope="col">音</th>
            <th scope="col">判定</th>
            <th scope="col">入力</th>
          </tr>
        </thead>
        <tbody>
          {#each result.score.judgments as judgment (judgment.noteIndex)}
            <tr>
              <td>{judgment.noteIndex + 1}</td>
              <td>{judgment.verdict}</td>
              <td>{judgment.inputIndex === null ? "—" : judgment.inputIndex + 1}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {:else}
      <p class="error-code">採点できません: {result.error}</p>
    {/if}
  {/if}
</section>
