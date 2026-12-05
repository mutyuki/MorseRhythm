<script lang="ts">
  import type { GameView, ScoringResult } from "@morse/application";
  import type { InputEdge } from "@morse/browser-runtime";
  import { onMount } from "svelte";

  import {
    type DebugBattleStatus,
    createDebugBattle,
  } from "./bootstrap/debug-battle.js";
  import { connectRealClient } from "./bootstrap/real-client.js";
  import type { RealClientDiagnostics } from "./bootstrap/real-client.js";
  import { serverOrigin } from "./bootstrap/server-config.js";
  import {
    type DebugConfigInfo,
    type DebugSelectionInfo,
    createDebugClient,
  } from "./bootstrap/create-debug-client.js";
  import DiagnosticsPanel from "./debug-ui/DiagnosticsPanel.svelte";
  import HostPanel from "./debug-ui/HostPanel.svelte";
  import {
    IMPLEMENTATION_STAGES,
    IMPLEMENTATION_STATES,
  } from "./debug-ui/implementation-status.js";
  import ParticipantPanel from "./debug-ui/ParticipantPanel.svelte";
  import RealRoomPanel from "./debug-ui/RealRoomPanel.svelte";
  import ScoringPanel from "./debug-ui/ScoringPanel.svelte";
  import { SCORING_SCENARIOS, type ScoringScenario } from "./debug-ui/test-inputs.js";

  type Mode = "mock" | "device";

  // 既存の診断・採点テスト用fixture（L-00〜L-04）
  const debug = createDebugClient();
  const { client, clock } = debug;
  const config: DebugConfigInfo = debug.config;
  const selection: DebugSelectionInfo = debug.selection;

  // 実GameClient（インメモリ）へ接続した模擬対戦（L-06）
  const mockBattle = createDebugBattle();
  mockBattle.addParticipant();
  let battle = mockBattle;
  let deviceRole: "host" | "participant" = $state("host");
  let deviceCode = $state("");
  let deviceStatus = $state<"idle" | "connecting" | "error">("idle");
  let deviceStop: (() => void) | null = null;
  let deviceDiagnostics: RealClientDiagnostics | null = $state(null);

  let mode: Mode = $state("mock");
  let hostView: GameView = $state(battle.status().host);
  let battleStatus: DebugBattleStatus = $state(battle.status());
  let selectedIndex = $state(0);
  let participantView: GameView = $state(
    battle.status().participants[0]?.view ?? battle.status().host
  );

  let clockNowMs = $state(Number(clock.now()));
  let scoringSelected: ScoringScenario | null = $state(null);
  let scoringResult: ScoringResult | null = $state(null);
  let fixtureView = $state(client.getSnapshot());
  let inputHeld = $state(false);
  let inputCount = $state(0);
  let realNotes: { durationMs: number; startMs: number }[] = [];
  let pressClientMs: number | null = null;

  const MODE_DESCRIPTIONS: Record<Mode, string> = {
    mock: "1つの画面で複数人を模擬します（実通信は未使用）。",
    device: "実サーバーへ接続します。ホストは部屋コードを作成し、参加者はそのコードで入ります。",
  };

  async function setMode(next: Mode) {
    mode = next;
    if (next === "mock") {
      deviceStop?.();
      deviceStop = null;
      battle = mockBattle;
      refresh();
      return;
    }
    deviceStatus = "connecting";
    try {
      const bundle = await connectRealClient({
        origin: serverOrigin,
        role: deviceRole,
        ...(deviceRole === "participant" ? { roomCode: deviceCode.trim() } : {}),
      });
      deviceStop = bundle.controller.subscribe(refresh);
      battle = bundle.controller;
      deviceStatus = "idle";
      refresh();
      setTimeout(() => {
        deviceDiagnostics = bundle.diagnostics();
      }, 1500);
    } catch {
      deviceStatus = "error";
    }
  }

  function refresh() {
    battleStatus = battle.status();
    hostView = battleStatus.host;
    participantView =
      battleStatus.participants[selectedIndex]?.view ?? hostView;
  }

  function selectParticipant(index: number) {
    selectedIndex = index;
    realNotes = [];
    inputCount = 0;
    pressClientMs = null;
    inputHeld = false;
    refresh();
  }

  function handleInputEdge(edge: InputEdge) {
    if (edge.kind === "press") {
      inputHeld = true;
      pressClientMs = edge.occurredAtClientMonoMs;
      return;
    }
    if (edge.kind === "cancel") {
      inputHeld = false;
      pressClientMs = null;
      return;
    }
    inputHeld = false;
    if (pressClientMs === null) {
      return;
    }
    const start = battle.inputStartClientMs() ?? 0;
    const startMs = pressClientMs - start;
    const durationMs = Math.max(0, edge.occurredAtClientMonoMs - pressClientMs);
    pressClientMs = null;
    if (startMs < 0) {
      return;
    }
    realNotes.push({ durationMs, startMs });
    inputCount += 1;
  }

  async function submitReal() {
    await battle.submitReal(selectedIndex, realNotes);
    realNotes = [];
    inputCount = 0;
    refresh();
  }

  async function run(action: () => Promise<unknown>) {
    await action();
    refresh();
  }

  function startReason(): string | null {
    if (battleStatus.started) {
      return "開始済み";
    }
    const joined = battleStatus.participants.filter(
      (participant) => participant.joined
    );
    if (joined.length === 0) {
      return "参加者がいません（NOT_ENOUGH_PLAYERS）";
    }
    if (joined.some((participant) => !participant.ready)) {
      return "接続中の全員の準備完了が必要です（NOT_READY）";
    }
    if (!battleStatus.audioEnabled) {
      return "音声の準備が必要です（AUDIO_UNAVAILABLE・テスト用）";
    }
    return null;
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
    const stopBattle = battle.subscribe(refresh);
    const stopFixture = client.subscribe((next) => {
      fixtureView = next;
    });
    refresh();
    return () => {
      stopBattle();
      stopFixture();
      battle.dispose();
      client.dispose();
    };
  });
</script>

<svelte:head>
  <title>MorseRhythm 仮UI</title>
</svelte:head>

<header class="app-header">
  <h1>MorseRhythm 仮UI</h1>
  <p class="test-banner" role="note">
    模擬モード: 実通信・実音声は未実装（テスト用のインメモリ接続）
  </p>

  <p class="connection">接続: インメモリ（仮） / 実通信は L-08 で実装</p>

  <fieldset class="mode">
    <legend>モード</legend>
    <label>
      <input checked={mode === "mock"} onchange={() => setMode("mock")} type="radio" value="mock" />
      模擬モード
    </label>
    <label>
      <input checked={mode === "device"} onchange={() => setMode("device")} type="radio" value="device" />
      実端末モード
    </label>
  </fieldset>
  <p class="mode-description">{MODE_DESCRIPTIONS[mode]}</p>

  {#if mode === "device"}
    <div class="actions">
      <label><input bind:group={deviceRole} type="radio" value="host" /> ホスト</label>
      <label><input bind:group={deviceRole} type="radio" value="participant" /> 参加者</label>
      {#if deviceRole === "participant"}
        <label>部屋コード <input bind:value={deviceCode} maxlength="6" size="8" /></label>
      {/if}
      <button disabled={deviceStatus === "connecting"} onclick={() => setMode("device")} type="button">
        {deviceStatus === "connecting" ? "接続中…" : "実通信で接続"}
      </button>
      {#if deviceStatus === "error"}<span class="start-reason">接続失敗（CONNECTION_FAILED）</span>{/if}
    </div>
  {/if}
</header>

<main>
  <HostPanel
    onAddParticipant={() => {
      battle.addParticipant();
      refresh();
    }}
    onCreateRoom={() => run(() => battle.createRoom())}
    onEnableAudio={() => run(() => battle.enableAudio())}
    onReadyAll={() => run(() => battle.readyAll())}
    onRunPerfect={() => run(() => battle.runPerfectBattle(10, 10))}
    onStart={() => run(() => battle.start())}
    onSubmitAll={() => run(() => battle.submitAllPerfect())}
    startReason={startReason()}
    status={battleStatus}
    view={hostView}
  />
  <ParticipantPanel
    inputCount={inputCount}
    inputHeld={inputHeld}
    onInputEdge={handleInputEdge}
    onSubmitReal={submitReal}
    onJoin={() => run(() => battle.joinParticipant(selectedIndex))}
    onReady={() => run(() => battle.readyParticipant(selectedIndex))}
    onSelect={selectParticipant}
    onSubmitEmpty={() => run(() => battle.submitEmpty(selectedIndex))}
    onSubmitPerfect={() => run(() => battle.submitPerfect(selectedIndex))}
    selectedIndex={selectedIndex}
    status={battleStatus}
    view={participantView}
  />
  <RealRoomPanel />
  <DiagnosticsPanel
    measured={deviceDiagnostics}
    {config}
    {clockNowMs}
    onAdvance={advanceFakeClock}
    onReset={resetFakeClock}
    {selection}
    view={fixtureView}
  />
  <ScoringPanel
    onSelect={selectScoring}
    result={scoringResult}
    scenarios={SCORING_SCENARIOS}
    selected={scoringSelected}
  />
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
</main>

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
