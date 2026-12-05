<script lang="ts">
  import type {
    ActionErrorCode,
    ActionResult,
    ScoringResult,
  } from "@morse/application";
  import { onMount } from "svelte";

  import {
    type DebugAssignmentInfo,
    type DebugConfigInfo,
    type DebugSelectionInfo,
    createDebugClient,
  } from "./bootstrap/create-debug-client.js";
  import type { ScoringScenario } from "./debug-ui/test-inputs.js";
  import DiagnosticsPanel from "./debug-ui/DiagnosticsPanel.svelte";
  import HostPanel from "./debug-ui/HostPanel.svelte";
  import {
    IMPLEMENTATION_STAGES,
    IMPLEMENTATION_STATES,
  } from "./debug-ui/implementation-status.js";
  import ParticipantPanel from "./debug-ui/ParticipantPanel.svelte";
  import TestDriverPanel from "./debug-ui/TestDriverPanel.svelte";

  type Mode = "mock" | "device";
  type FixtureAction = "createRoom" | "leaveRoom" | "enableHostAudio";

  const debug = createDebugClient();
  const { client, clock } = debug;
  const config: DebugConfigInfo = debug.config;
  const selection: DebugSelectionInfo = debug.selection;
  const assignment: DebugAssignmentInfo | null = debug.assignment;
  let view = $state(client.getSnapshot());
  let actionMessage = $state("");
  let clockNowMs = $state(Number(clock.now()));
  let scoringSelected: ScoringScenario | null = $state(null);
  let scoringResult: ScoringResult | null = $state(null);

  let mode: Mode = $state("mock");

  const MODE_DESCRIPTIONS: Record<Mode, string> = {
    mock: "1つの画面で複数人を模擬します（L-06で実装）。",
    device: "各自の端末から同じ部屋へ参加します（L-08で実装）。",
  };

  const ACTION_MESSAGES: Record<ActionErrorCode, string> = {
    AUDIO_UNAVAILABLE: "音声を利用できません",
    CONFIG_INCOMPLETE: "設定が不足しています",
    CONFIG_INVALID: "設定が不正です",
    DISPOSED: "接続を終了しました",
    INVALID_PHASE: "今の段階では操作できません",
    NOT_ENOUGH_PLAYERS: "参加者が足りません",
    NOT_HOST: "ホスト権限がありません",
    NOT_READY: "全員の準備ができていません",
    ROOM_FULL: "部屋が満員です",
  };

  function describeResult(result: ActionResult): string {
    if (result.ok) {
      return "成功しました（テスト表示）";
    }
    return `${ACTION_MESSAGES[result.error]}（${result.error}）`;
  }

  async function runAction(action: FixtureAction) {
    const result = await client.actions[action]();
    actionMessage = describeResult(result);
  }

  function selectScoring(scenario: ScoringScenario) {
    scoringSelected = scenario;
    const inputs = debug.scoringInputs;
    scoringResult = inputs
      ? client.submitTestPerformance(inputs[scenario])
      : null;
  }

  function advanceFakeClock() {
    clock.advance(2000);
    clockNowMs = Number(clock.now());
  }

  function resetFakeClock() {
    clock.resetForTest();
    clockNowMs = Number(clock.now());
  }

  onMount(() => {
    const stop = client.subscribe((next) => {
      view = next;
    });
    return () => {
      stop();
      client.dispose();
    };
  });
</script>

<svelte:head>
  <title>MorseRhythm 仮UI</title>
</svelte:head>

<header class="app-header">
  <h1>MorseRhythm 仮UI</h1>

  {#if view.isTestFixture}
    <p class="test-banner" role="note">テスト表示（実データではありません）</p>
  {/if}

  <p class="connection">
    接続: {view.connection === "offline"
      ? "未接続（L-08で実装）"
      : view.connection}
  </p>

  <fieldset class="mode">
    <legend>モード</legend>
    <label>
      <input bind:group={mode} type="radio" value="mock" />
      模擬モード
    </label>
    <label>
      <input bind:group={mode} type="radio" value="device" />
      実端末モード
    </label>
  </fieldset>
  <p class="mode-description">{MODE_DESCRIPTIONS[mode]}</p>

  {#if actionMessage}
    <p aria-live="polite" class="action-message" role="status">
      {actionMessage}
    </p>
  {/if}
</header>

<main>
  <HostPanel {view} onAction={runAction} />
  <ParticipantPanel
    {view}
    {assignment}
    onSelectScoring={selectScoring}
    {scoringResult}
    {scoringSelected}
  />
  <DiagnosticsPanel
    {view}
    {config}
    {selection}
    {clockNowMs}
    onAdvance={advanceFakeClock}
    onReset={resetFakeClock}
  />
  <TestDriverPanel />
</main>

<section aria-labelledby="status-heading" class="status">
  <h2 id="status-heading">実装状況</h2>
  <p class="note">
    状態は <code>implementation-status.ts</code> の1つの表から描画しています。未実装の操作はすべて無効表示です。
  </p>
  <table>
    <caption>ロジック層の実装状況（L-00〜L-12）</caption>
    <thead>
      <tr>
        <th scope="col">段階</th>
        <th scope="col">内容</th>
        <th scope="col">状態</th>
      </tr>
    </thead>
    <tbody>
      {#each IMPLEMENTATION_STAGES as stage (stage.id)}
        <tr>
          <th scope="row">{stage.id}</th>
          <td>
            {stage.label}
            <span class="summary">{stage.summary}</span>
          </td>
          <td><span class="badge" data-state={stage.state}>{stage.state}</span></td>
        </tr>
      {/each}
    </tbody>
  </table>
  <p class="legend">状態の種類: {IMPLEMENTATION_STATES.join(" / ")}</p>
</section>

<footer class="app-footer">
  <p>
    この画面はロジック層を確認するための仮UIです。表示はテキスト・ボタン・表だけで、値はテスト表示です。
  </p>
</footer>

<style>
  :global(body) {
    margin: 0;
    background: #f5f5f4;
    color: #1c1917;
    font-family:
      system-ui,
      -apple-system,
      "Hiragino Kaku Gothic ProN",
      "Noto Sans JP",
      sans-serif;
    line-height: 1.6;
  }

  :global(*) {
    box-sizing: border-box;
  }

  :global(header),
  :global(footer) {
    max-width: 960px;
    margin: 0 auto;
  }

  .app-header {
    padding: 24px 16px 8px;
  }

  h1 {
    margin: 0 0 4px;
    font-size: 1.5rem;
  }

  .test-banner {
    margin: 0 0 12px;
    padding: 8px 12px;
    border: 1px solid #f59e0b;
    border-radius: 8px;
    background: #fef3c7;
    color: #92400e;
    font-weight: 700;
  }

  .connection {
    margin: 0 0 16px;
    padding: 8px 12px;
    border: 1px solid #d6d3d1;
    border-radius: 8px;
    background: #fffbeb;
    font-weight: 600;
  }

  .mode {
    display: flex;
    gap: 16px;
    margin: 0 0 8px;
    padding: 8px 12px;
    border: 1px solid #d6d3d1;
    border-radius: 8px;
  }

  .mode legend {
    padding: 0 4px;
    font-weight: 600;
  }

  .mode-description {
    margin: 0 0 12px;
    color: #57534e;
  }

  .action-message {
    margin: 0 0 12px;
    padding: 8px 12px;
    border: 1px solid #93c5fd;
    border-radius: 8px;
    background: #eff6ff;
    color: #1e3a8a;
  }

  :global(main) {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
    max-width: 960px;
    margin: 0 auto;
    padding: 0 16px;
  }

  :global(main > section:last-child) {
    grid-column: 1 / -1;
  }

  @media (width < 760px) {
    :global(main) {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  :global(main section) {
    margin: 0;
    padding: 16px;
    border: 1px solid #d6d3d1;
    border-radius: 12px;
    background: #fff;
  }

  :global(.panel-heading) {
    margin: 0 0 8px;
    font-size: 1.125rem;
  }

  :global(.test-badge) {
    margin-left: 8px;
    padding: 1px 8px;
    border-radius: 999px;
    background: #fef3c7;
    color: #92400e;
    font-size: 0.75rem;
    font-weight: 600;
    vertical-align: middle;
  }

  :global(.panel-status) {
    margin: 0 0 12px;
    color: #57534e;
  }

  :global(.actions) {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin: 0 0 8px;
  }

  :global(.actions button) {
    padding: 8px 16px;
    border: 1px solid #a8a29e;
    border-radius: 8px;
    background: #e7e5e4;
    color: #78716c;
    font: inherit;
    cursor: not-allowed;
  }

  :global(.actions button:enabled) {
    border-color: #1d4ed8;
    background: #1d4ed8;
    color: #fff;
    cursor: pointer;
  }

  :global(.actions button:enabled:hover) {
    background: #1e40af;
  }

  :global(.press-button) {
    min-width: 240px;
    min-height: 96px;
    font-size: 1.25rem;
  }

  :global(.hint) {
    margin: 0 0 12px;
    color: #78716c;
    font-size: 0.875rem;
  }

  :global(.panel-section table) {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.9375rem;
  }

  :global(.panel-section caption) {
    margin-bottom: 6px;
    color: #57534e;
    font-size: 0.875rem;
    text-align: left;
  }

  :global(.panel-section th),
  :global(.panel-section td) {
    padding: 6px 8px;
    border-top: 1px solid #e7e5e4;
    text-align: left;
    vertical-align: top;
  }

  :global(.panel-section thead th) {
    border-bottom: 1px solid #a8a29e;
    color: #57534e;
  }

  :global(.panel-section th[scope="row"]) {
    width: 48%;
    font-weight: 500;
    color: #57534e;
  }

  :global(.unimplemented) {
    color: #78716c;
  }

  .status {
    max-width: 960px;
    margin: 16px auto;
    padding: 16px;
    border: 1px solid #d6d3d1;
    border-radius: 12px;
    background: #fff;
  }

  .status h2 {
    margin: 0 0 8px;
    font-size: 1.125rem;
  }

  .note,
  .legend {
    margin: 0 0 12px;
    color: #57534e;
    font-size: 0.875rem;
  }

  .status table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.9375rem;
  }

  .status caption {
    margin-bottom: 8px;
    font-weight: 600;
    text-align: left;
  }

  .status th,
  .status td {
    padding: 8px;
    border-top: 1px solid #e7e5e4;
    text-align: left;
    vertical-align: top;
  }

  .status thead th {
    border-top: none;
    border-bottom: 1px solid #a8a29e;
  }

  .status th[scope="row"] {
    width: 96px;
    font-variant-numeric: tabular-nums;
  }

  .summary {
    display: block;
    color: #78716c;
    font-size: 0.875rem;
  }

  .badge {
    display: inline-block;
    padding: 2px 10px;
    border-radius: 999px;
    background: #e7e5e4;
    color: #44403c;
    font-size: 0.8125rem;
    white-space: nowrap;
  }

  .badge[data-state="実装中"] {
    background: #fef3c7;
    color: #92400e;
  }

  .badge[data-state="検証済み"] {
    background: #dcfce7;
    color: #166534;
  }

  .app-footer {
    padding: 8px 16px 32px;
    color: #57534e;
    font-size: 0.875rem;
  }
</style>
