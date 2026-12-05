<script lang="ts">
  import {
    asRoundId,
    applyCommand,
    createBattleState,
    formatFraction,
    formatHp,
    type BattleCommand,
    type BattleState,
  } from "@morse/application";
  import { DEFAULT_BATTLE_CONFIG, deriveMaxHp } from "@morse/content";

  interface Scenario {
    readonly id: string;
    readonly label: string;
    readonly scores: readonly number[];
  }

  const SCENARIOS: readonly Scenario[] = [
    { id: "one-perfect", label: "1人・満点", scores: [100] },
    { id: "two-mixed", label: "2人・100/0", scores: [100, 0] },
    {
      id: "ten-perfect",
      label: "10人・満点",
      scores: Array.from({ length: 10 }, () => 100),
    },
    { id: "zero", label: "全員0点", scores: [0] },
  ];

  const MAX_HP = deriveMaxHp(DEFAULT_BATTLE_CONFIG);

  function initialConfig() {
    return {
      epoch: 0,
      maxHp: MAX_HP,
      maxRounds: DEFAULT_BATTLE_CONFIG.maxRounds,
      scoreMax: DEFAULT_BATTLE_CONFIG.scoreMax,
    };
  }

  let battle: BattleState = $state(createBattleState(initialConfig()));
  let selectedId = $state(SCENARIOS[0]?.id ?? "one-perfect");
  let message = $state("開始前です。");

  function selected(): Scenario | undefined {
    return SCENARIOS.find((scenario) => scenario.id === selectedId);
  }

  function run(current: BattleState, command: BattleCommand): BattleState {
    const result = applyCommand(current, command);
    if (!result.ok) {
      message = `拒否: ${result.error}`;
      return result.state;
    }
    message = result.effects.map((effect) => effect.type).join(", ");
    return result.state;
  }

  function advanceRound() {
    const scenario = selected();
    if (!scenario || battle.phase === "ended") {
      return;
    }

    let next = battle;
    if (!next.started) {
      next = run(next, { type: "start_battle" });
    }
    if (next.phase === "prepare" || next.phase === "resolve") {
      const roundId = asRoundId(
        `test-round-${next.progress.completedRounds + 1}`
      );
      next = run(next, { type: "prepare_round", roundId });
    }
    if (next.phase === "perform" && next.roundId) {
      next = run(next, {
        revision: next.revision + 1,
        roundId: next.roundId,
        scores: scenario.scores,
        type: "resolve_round",
      });
    }
    battle = next;
  }

  function reset() {
    battle = createBattleState(initialConfig());
    message = "リセットしました。";
  }
</script>

<section aria-labelledby="driver-heading" class="panel-section">
  <h2 class="panel-heading" id="driver-heading">
    テストDriver
    <span class="test-badge">実戦操作とは分離</span>
  </h2>
  <p class="hint">
    得点を明示注入してフェーズとHPを進めます。採点は行いません（採点テストは参加者面）。
  </p>

  <div class="actions">
    {#each SCENARIOS as scenario (scenario.id)}
      <label>
        <input bind:group={selectedId} type="radio" value={scenario.id} />
        {scenario.label}
      </label>
    {/each}
  </div>

  <div class="actions">
    <button onclick={advanceRound} type="button">次の1問を進める</button>
    <button onclick={reset} type="button">リセット</button>
  </div>
  <p class="panel-status" role="status">{message}</p>

  <div class="actions">
    <button onclick={() => (message = "指定者の切断: 実サーバー接続時に送信します")} type="button">指定者を切断</button>
    <button onclick={() => (message = "結果直前の切断: 実サーバー接続時に送信します")} type="button">結果直前に切断</button>
    <button onclick={() => (message = "ホスト切断: 実サーバー接続時に送信します")} type="button">ホストを切断</button>
    <button onclick={() => (message = "復帰: 実サーバー接続時に既存IDで再認証します")} type="button">復帰</button>
    <button onclick={() => (message = "途中参加: 実サーバー接続時に新IDで次問から参加します")} type="button">途中参加</button>
  </div>
  <p class="hint">
    L-09の終了・復帰・途中参加はサーバーの単一処理列で確定します。ここでは操作の入口のみを表示します。
  </p>

  <table>
    <caption>戦闘状態（テスト値）</caption>
    <tbody>
      <tr><th scope="row">フェーズ</th><td>{battle.phase}</td></tr>
      <tr>
        <th scope="row">問題</th>
        <td>{battle.progress.completedRounds} / {battle.progress.maxRounds}</td>
      </tr>
      <tr>
        <th scope="row">敵HP</th>
        <td>{formatHp(battle.progress.hp, 1)} / {MAX_HP}</td>
      </tr>
      <tr><th scope="row">勝敗</th><td>{battle.progress.outcome}</td></tr>
      <tr>
        <th scope="row">直前ダメージ</th>
        <td>
          {battle.lastResolution
            ? formatFraction(battle.lastResolution.damage, 1)
            : "—"}
        </td>
      </tr>
      <tr>
        <th scope="row">直前の得点</th>
        <td>{battle.lastResolution?.scores.join(" / ") ?? "—"}</td>
      </tr>
      <tr>
        <th scope="row">終了理由</th>
        <td>{battle.endedReason ?? "—"}</td>
      </tr>
    </tbody>
  </table>
</section>
