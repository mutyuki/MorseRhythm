<script lang="ts">
  import type { GameView, ScoringResult } from "@morse/application";
  import { createAccompanimentPlan } from "@morse/application";
  import type { AudioOutput, InputEdge } from "@morse/browser-runtime";
  import { createAudioOutput } from "@morse/browser-runtime";
  import { onMount } from "svelte";

  import {
    type DebugConfigInfo,
    type DebugSelectionInfo,
    createDebugClient,
  } from "../bootstrap/create-debug-client.js";
  import {
    type DebugBattleStatus,
    createDebugBattle,
  } from "../bootstrap/debug-battle.js";
  import type { RealClientDiagnostics } from "../bootstrap/real-client.js";
  import { connectRealClient } from "../bootstrap/real-client.js";
  import { serverOrigin } from "../bootstrap/server-config.js";
  import DiagnosticsPanel from "../debug-ui/DiagnosticsPanel.svelte";
  import HostPanel from "../debug-ui/HostPanel.svelte";
  import ParticipantPanel from "../debug-ui/ParticipantPanel.svelte";
  import RealRoomPanel from "../debug-ui/RealRoomPanel.svelte";
  import ScoringPanel from "../debug-ui/ScoringPanel.svelte";
  import {
    SCORING_SCENARIOS,
    type ScoringScenario,
  } from "../debug-ui/test-inputs.js";
  import JoinQr from "../screens/JoinQr.svelte";

  interface AdminPlayerSummary {
    readonly avatarCoreShape: string;
    readonly avatarShape: string;
    readonly connected: boolean;
    readonly displayName: string | null;
    readonly pendingNextRound: boolean;
    readonly playerId: string;
    readonly ready: boolean;
    readonly score: number | null;
    readonly totalScore: number;
  }

  interface AdminRoomSummary {
    readonly audioEnabled: boolean;
    readonly battleId: string | null;
    readonly bossHp: number;
    readonly hostOnline: boolean;
    readonly maxHp: number;
    readonly phase: string;
    readonly players: readonly AdminPlayerSummary[];
    readonly roomCode: string;
    readonly roomId: string;
    readonly roundId: string | null;
  }

  interface AdminStatePayload {
    readonly configuredRoomCode: string | null;
    readonly rooms: readonly AdminRoomSummary[];
    readonly serverNowMs: number;
  }

  const POLL_INTERVAL_MS = 1500;
  const ADMIN_TOKEN_STORAGE_KEY = "morse.admin.token";
  const CLICK_BPM = 120;
  const CLICK_BEAT_SECONDS = 60 / CLICK_BPM;
  const CLICK_LOOKAHEAD_SECONDS = 0.4;
  const MAX_TAP_SAMPLES = 8;

  const PHASE_LABELS: Record<string, string> = {
    collect: "集計中",
    count_in: "カウントイン",
    ended: "終了",
    example: "お手本",
    lobby: "受付中",
    perform: "入力中",
    prepare: "準備中",
    question: "出題中",
    resolve: "結果",
  };

  // --- ブース運営パネル（HTTPポーリング・WS非干渉） ---
  let adminToken = $state("");
  let authRequired = $state(false);
  let adminError = $state<string | null>(null);
  let adminNotice = $state<string | null>(null);
  let adminLoading = $state(false);
  let actionBusy = $state(false);
  let lastPolledAt = $state<string | null>(null);
  let adminState = $state<AdminStatePayload | null>(null);
  let selectedRoomId = $state<string | null>(null);
  let pollInFlight = false;

  const activeRoom = $derived.by((): AdminRoomSummary | null => {
    const rooms = adminState?.rooms ?? [];
    if (rooms.length === 0) {
      return null;
    }
    if (selectedRoomId) {
      const matched = rooms.find((room) => room.roomId === selectedRoomId);
      if (matched) {
        return matched;
      }
    }
    const configured = adminState?.configuredRoomCode;
    if (configured) {
      const matched = rooms.find((room) => room.roomCode === configured);
      if (matched) {
        return matched;
      }
    }
    return rooms[0] ?? null;
  });

  const activeCode = $derived(
    activeRoom?.roomCode ?? adminState?.configuredRoomCode ?? ""
  );

  const joinUrl = $derived.by(() => {
    if (!activeCode) {
      return "";
    }
    const origin =
      typeof window === "undefined" ? serverOrigin : window.location.origin;
    return `${origin}/join/${encodeURIComponent(activeCode)}?openExternalBrowser=1`;
  });

  const bossHpPercent = $derived.by(() => {
    if (!activeRoom || activeRoom.maxHp <= 0) {
      return 0;
    }
    return Math.max(
      0,
      Math.min(100, Math.round((activeRoom.bossHp / activeRoom.maxHp) * 100))
    );
  });

  function adminHeaders(json = false): HeadersInit {
    const headers: Record<string, string> = {};
    if (json) {
      headers["content-type"] = "application/json";
    }
    const token = adminToken.trim();
    if (token) {
      headers["x-admin-token"] = token;
    }
    return headers;
  }

  function saveAdminToken() {
    try {
      const token = adminToken.trim();
      if (token) {
        window.sessionStorage.setItem(ADMIN_TOKEN_STORAGE_KEY, token);
      } else {
        window.sessionStorage.removeItem(ADMIN_TOKEN_STORAGE_KEY);
      }
    } catch {
      // sessionStorage が使えない環境は無視する
    }
  }

  async function pollAdminState(manual = false) {
    if (pollInFlight) {
      return;
    }
    pollInFlight = true;
    if (manual) {
      adminLoading = true;
    }
    try {
      const response = await fetch(`${serverOrigin}/api/admin/state`, {
        cache: "no-store",
        headers: adminHeaders(),
      });
      if (response.status === 401 || response.status === 403) {
        authRequired = true;
        adminError =
          response.status === 401
            ? "管理トークン（ADMIN_TOKEN）が必要です。"
            : "外部アクセスが拒否されました（HOST_LOCAL_ONLY=1 またはトークン不一致）。";
        return;
      }
      if (!response.ok) {
        adminError = `状態取得に失敗しました（HTTP ${response.status}）`;
        return;
      }
      const data = (await response.json()) as AdminStatePayload;
      adminState = data;
      authRequired = false;
      adminError = null;
      lastPolledAt = new Date().toLocaleTimeString("ja-JP", {
        hour12: false,
      });
    } catch {
      adminError = "サーバーへ接続できません。起動状態を確認してください。";
    } finally {
      pollInFlight = false;
      adminLoading = false;
    }
  }

  async function applyAdminToken() {
    saveAdminToken();
    await pollAdminState(true);
  }

  async function postAdminAction(
    path: string,
    body?: Record<string, unknown>,
    successMessage?: (payload: Record<string, unknown>) => string
  ) {
    if (actionBusy) {
      return;
    }
    actionBusy = true;
    adminNotice = null;
    try {
      const response = await fetch(`${serverOrigin}${path}`, {
        ...(body ? { body: JSON.stringify(body) } : {}),
        headers: adminHeaders(Boolean(body)),
        method: "POST",
      });
      if (response.status === 401 || response.status === 403) {
        authRequired = true;
        adminError = "操作には管理トークン（ADMIN_TOKEN）が必要です。";
        return;
      }
      const payload = (await response.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      if (!response.ok) {
        adminError = `操作に失敗しました（${String(payload.error ?? response.status)}）`;
        return;
      }
      adminError = null;
      if (successMessage) {
        adminNotice = successMessage(payload);
      }
      await pollAdminState();
    } catch {
      adminError = "操作リクエストの送信に失敗しました。";
    } finally {
      actionBusy = false;
    }
  }

  function handleAbort() {
    if (!activeRoom) {
      return;
    }
    void postAdminAction(
      `/api/admin/rooms/${encodeURIComponent(activeRoom.roomId)}/abort`,
      undefined,
      () => "バトルを中断し、受付（ロビー）へ戻しました。"
    );
  }

  function handleReturnToLobby() {
    if (!activeRoom) {
      return;
    }
    void postAdminAction(
      `/api/admin/rooms/${encodeURIComponent(activeRoom.roomId)}/return-to-lobby`,
      undefined,
      () => "受付（ロビー）へ戻しました。"
    );
  }

  function handleClearRoom() {
    if (!activeRoom) {
      return;
    }
    void postAdminAction(
      `/api/admin/rooms/${encodeURIComponent(activeRoom.roomId)}/clear`,
      undefined,
      (payload) =>
        `全員退出を実行しました（退出人数: ${Number(payload.evictedCount ?? 0)}名）。`
    );
  }

  function handleKickPlayer(player: AdminPlayerSummary) {
    if (!activeRoom) {
      return;
    }
    const label = player.displayName ?? player.playerId;
    void postAdminAction(
      `/api/admin/rooms/${encodeURIComponent(activeRoom.roomId)}/kick`,
      { playerId: player.playerId },
      () => `${label} をキックしました。`
    );
  }

  function handlePrintQr() {
    if (typeof window !== "undefined") {
      window.print();
    }
  }

  // --- スピーカー音＆遅延テスト ---
  const clickBasePlan = createAccompanimentPlan({ bars: 1 });
  let speakerAudio: AudioOutput | null = null;
  let speakerTimer: ReturnType<typeof setInterval> | null = null;
  let speakerRunning = $state(false);
  let speakerError = $state<string | null>(null);
  let beatOriginAudioSec = 0;
  let tapOffsetsMs = $state<number[]>([]);

  const meanOffsetMs = $derived.by((): number | null => {
    if (tapOffsetsMs.length === 0) {
      return null;
    }
    const sum = tapOffsetsMs.reduce((acc, value) => acc + value, 0);
    return Math.round(sum / tapOffsetsMs.length);
  });

  const latestOffsetMs = $derived(
    tapOffsetsMs.length > 0 ? (tapOffsetsMs.at(-1) ?? null) : null
  );

  function formatSignedMs(value: number | null): string {
    if (value === null) {
      return "—";
    }
    const rounded = Math.round(value);
    return `${rounded >= 0 ? "+" : ""}${rounded} ms`;
  }

  function stopSpeakerTest() {
    if (speakerTimer !== null) {
      clearInterval(speakerTimer);
      speakerTimer = null;
    }
    speakerAudio?.stop();
    speakerRunning = false;
  }

  async function toggleSpeakerTest() {
    if (speakerRunning) {
      stopSpeakerTest();
      return;
    }
    speakerError = null;
    if (!speakerAudio) {
      speakerAudio = createAudioOutput();
    }
    const readiness = await speakerAudio.prepare();
    if (readiness !== "ready") {
      speakerError = `音声を開始できません（${readiness}）`;
      return;
    }
    const audio = speakerAudio;
    beatOriginAudioSec = audio.audioTimeSeconds() + 0.1;
    let nextBeat = 0;

    const pump = () => {
      const nowSec = audio.audioTimeSeconds();
      nextBeat = Math.max(
        nextBeat,
        Math.ceil((nowSec - beatOriginAudioSec) / CLICK_BEAT_SECONDS)
      );
      while (
        beatOriginAudioSec + nextBeat * CLICK_BEAT_SECONDS <
        nowSec + CLICK_LOOKAHEAD_SECONDS
      ) {
        const beatTime = beatOriginAudioSec + nextBeat * CLICK_BEAT_SECONDS;
        const role = nextBeat % 4 === 0 ? "accent" : "weak";
        audio.schedule(
          {
            ...clickBasePlan,
            bars: 1,
            beats: [{ atUnits: 0, role }],
          },
          {
            bpm: CLICK_BPM,
            startsAtAudioSeconds: beatTime,
          }
        );
        nextBeat += 1;
      }
    };

    pump();
    speakerTimer = setInterval(pump, 25);
    speakerRunning = true;
  }

  function recordSpeakerTap() {
    if (!(speakerRunning && speakerAudio)) {
      return;
    }
    const nowSec = speakerAudio.audioTimeSeconds();
    const beatsElapsed = (nowSec - beatOriginAudioSec) / CLICK_BEAT_SECONDS;
    const offsetMs = Math.round(
      (beatsElapsed - Math.round(beatsElapsed)) * CLICK_BEAT_SECONDS * 1000
    );
    tapOffsetsMs = [...tapOffsetsMs.slice(-(MAX_TAP_SAMPLES - 1)), offsetMs];
  }

  function resetSpeakerTaps() {
    tapOffsetsMs = [];
  }

  // --- 既存の開発用モックUI / 診断 ---
  type Mode = "mock" | "device";

  const debug = createDebugClient();
  const { client, clock } = debug;
  const config: DebugConfigInfo = debug.config;
  const selection: DebugSelectionInfo = debug.selection;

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
    device:
      "実サーバーへ接続します。ホストは部屋コードを作成し、参加者はそのコードで入ります。",
    mock: "1つの画面で複数人を模擬します（実通信は未使用）。",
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
        ...(deviceRole === "participant"
          ? { roomCode: deviceCode.trim() }
          : {}),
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
    try {
      const saved = window.sessionStorage.getItem(ADMIN_TOKEN_STORAGE_KEY);
      if (saved) {
        adminToken = saved;
      }
    } catch {
      // sessionStorage が使えない環境は無視する
    }

    void pollAdminState(true);
    const pollTimer = setInterval(() => {
      void pollAdminState();
    }, POLL_INTERVAL_MS);

    const stopBattle = battle.subscribe(refresh);
    const stopFixture = client.subscribe((next) => {
      fixtureView = next;
    });
    refresh();

    return () => {
      clearInterval(pollTimer);
      stopSpeakerTest();
      speakerAudio?.dispose();
      speakerAudio = null;
      deviceStop?.();
      stopBattle();
      stopFixture();
      battle.dispose();
      client.dispose();
    };
  });
</script>

<svelte:head>
  <title>MorseRhythm ブース運営パネル</title>
</svelte:head>

<div class="ops-shell">
  <section class="ops-card no-print" aria-label="ブース運営パネル">
    <div class="ops-header">
      <div>
        <h1>ブース運営パネル（ライブ・WS非干渉）</h1>
        <p class="ops-subtitle">
          HTTPポーリング（1.5秒間隔）で監視・操作します。プロジェクターのホスト接続には干渉しません。
        </p>
      </div>
      <div class="ops-header-links">
        <a class="ops-link" href="/">← 本番画面へ戻る</a>
        <button
          class="ops-btn ops-btn-secondary"
          disabled={adminLoading}
          onclick={() => pollAdminState(true)}
          type="button"
        >
          {adminLoading ? "更新中…" : "今すぐ更新"}
        </button>
      </div>
    </div>

    {#if authRequired}
      <div class="ops-auth" role="alert">
        <label class="ops-auth-label">
          ADMIN_TOKEN
          <input
            autocomplete="off"
            bind:value={adminToken}
            placeholder="管理トークンを入力"
            type="password"
          />
        </label>
        <button
          class="ops-btn ops-btn-primary"
          onclick={applyAdminToken}
          type="button"
        >
          認証して再取得
        </button>
      </div>
    {/if}

    {#if adminError}
      <p class="ops-banner ops-banner-error" role="alert">{adminError}</p>
    {/if}
    {#if adminNotice}
      <p class="ops-banner ops-banner-ok" role="status">{adminNotice}</p>
    {/if}

    {#if (adminState?.rooms.length ?? 0) > 1}
      <div class="ops-room-picker">
        <label>
          対象の部屋:
          <select
            onchange={(event) => {
              selectedRoomId = (event.currentTarget as HTMLSelectElement).value;
            }}
            value={activeRoom?.roomId ?? ""}
          >
            {#each adminState?.rooms ?? [] as room (room.roomId)}
              <option value={room.roomId}>
                {room.roomCode} ({room.phase} / {room.players.length}名)
              </option>
            {/each}
          </select>
        </label>
      </div>
    {/if}

    <div class="ops-status-grid">
      <div class="stat-tile">
        <span class="stat-label">ROOM_CODE</span>
        <strong class="stat-code">{activeCode || "未作成"}</strong>
      </div>
      <div class="stat-tile">
        <span class="stat-label">ホスト / 音声</span>
        <div class="badge-row">
          <span
            class="badge"
            class:badge-ok={activeRoom?.hostOnline === true}
            class:badge-warn={activeRoom?.hostOnline !== true}
          >
            {activeRoom?.hostOnline ? "ホスト接続中" : "ホスト未接続"}
          </span>
          <span
            class="badge"
            class:badge-ok={activeRoom?.audioEnabled === true}
            class:badge-warn={activeRoom?.audioEnabled !== true}
          >
            {activeRoom?.audioEnabled ? "音声有効" : "音声未準備"}
          </span>
        </div>
      </div>
      <div class="stat-tile">
        <span class="stat-label">フェーズ / ラウンド</span>
        <strong>
          {activeRoom
            ? `${PHASE_LABELS[activeRoom.phase] ?? activeRoom.phase} (${activeRoom.phase})`
            : "部屋なし"}
        </strong>
        <span class="stat-sub">
          roundId: {activeRoom?.roundId ?? "—"}
        </span>
      </div>
      <div class="stat-tile">
        <span class="stat-label">ボス HP</span>
        <strong>
          {activeRoom ? `${activeRoom.bossHp} / ${activeRoom.maxHp}` : "—"}
        </strong>
        <div class="hp-bar" aria-hidden="true">
          <div class="hp-fill" style="width: {bossHpPercent}%"></div>
        </div>
      </div>
    </div>

    <div class="ops-controls" role="group" aria-label="ルーム一括操作">
      <button
        class="ops-btn ops-btn-warning ops-btn-large"
        disabled={!activeRoom || actionBusy}
        onclick={handleAbort}
        type="button"
      >
        バトル中断
      </button>
      <button
        class="ops-btn ops-btn-primary ops-btn-large"
        disabled={!activeRoom || actionBusy}
        onclick={handleReturnToLobby}
        type="button"
      >
        受付に戻す
      </button>
      <button
        class="ops-btn ops-btn-danger ops-btn-large"
        disabled={!activeRoom || actionBusy}
        onclick={handleClearRoom}
        type="button"
      >
        全員退出
      </button>
    </div>

    <div class="ops-players">
      <div class="ops-section-head">
        <h2>参加プレイヤー一覧（{activeRoom?.players.length ?? 0}名）</h2>
        <span class="poll-meta">
          {lastPolledAt ? `最終更新 ${lastPolledAt}` : "取得中…"}
        </span>
      </div>

      {#if activeRoom && activeRoom.players.length > 0}
        <div class="table-wrap">
          <table class="ops-table">
            <thead>
              <tr>
                <th>名前</th>
                <th>ID</th>
                <th>接続</th>
                <th>準備</th>
                <th>直近 / 累計</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {#each activeRoom.players as player (player.playerId)}
                <tr>
                  <td>{player.displayName ?? "（無記名）"}</td>
                  <td class="mono">{player.playerId}</td>
                  <td>
                    <span
                      class="badge"
                      class:badge-ok={player.connected}
                      class:badge-muted={!player.connected}
                    >
                      {player.connected ? "オンライン" : "切断"}
                    </span>
                  </td>
                  <td>
                    {#if player.pendingNextRound}
                      <span class="badge badge-warn">次問待ち</span>
                    {:else if player.ready}
                      <span class="badge badge-ok">準備OK</span>
                    {:else}
                      <span class="badge badge-muted">待機</span>
                    {/if}
                  </td>
                  <td class="mono">
                    {player.score ?? "—"} / {player.totalScore}
                  </td>
                  <td>
                    <button
                      class="ops-btn ops-btn-danger ops-btn-sm"
                      disabled={actionBusy}
                      onclick={() => handleKickPlayer(player)}
                      type="button"
                    >
                      キック
                    </button>
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {:else}
        <p class="ops-empty">現在参加しているプレイヤーはいません。</p>
      {/if}
    </div>
  </section>

  <div class="ops-subgrid">
    <section class="ops-card qr-print-card" aria-label="印刷用QRカード">
      <div class="ops-section-head no-print">
        <h2>印刷用QRカード</h2>
        <button
          class="ops-btn ops-btn-primary"
          disabled={!activeCode}
          onclick={handlePrintQr}
          type="button"
        >
          QRを印刷
        </button>
      </div>

      {#if activeCode}
        <div class="qr-card-body">
          <p class="qr-title">MorseRhythm 参加QR</p>
          <div class="qr-frame">
            <JoinQr value={joinUrl} />
          </div>
          <p class="qr-code-label">部屋コード</p>
          <p class="qr-giant-code">{activeCode}</p>
          <p class="qr-url">{joinUrl}</p>
        </div>
      {:else}
        <p class="ops-empty no-print">
          部屋コードがまだありません。ホスト画面を開くか ROOM_CODE を設定してください。
        </p>
      {/if}
    </section>

    <section class="ops-card no-print" aria-label="スピーカー音＆遅延テスト">
      <div class="ops-section-head">
        <h2>スピーカー音＆遅延テスト</h2>
      </div>
      <p class="ops-subtitle">
        120 BPM（500ms間隔）のクリック音を鳴らし、音に合わせてタップして平均オフセット（±ms）を計測します。
      </p>

      <div class="speaker-actions">
        <button
          class="ops-btn ops-btn-large"
          class:ops-btn-danger={speakerRunning}
          class:ops-btn-primary={!speakerRunning}
          onclick={toggleSpeakerTest}
          type="button"
        >
          {speakerRunning ? "120 BPM クリック停止" : "120 BPM クリック開始"}
        </button>
        <button
          class="ops-btn ops-btn-tap ops-btn-large"
          disabled={!speakerRunning}
          onpointerdown={recordSpeakerTap}
          type="button"
        >
          音に合わせてタップ
        </button>
        <button
          class="ops-btn ops-btn-secondary"
          disabled={tapOffsetsMs.length === 0}
          onclick={resetSpeakerTaps}
          type="button"
        >
          リセット
        </button>
      </div>

      {#if speakerError}
        <p class="ops-banner ops-banner-error">{speakerError}</p>
      {/if}

      <div class="speaker-metrics">
        <div class="metric-box">
          <span class="stat-label">平均オフセット（直近{tapOffsetsMs.length}/{MAX_TAP_SAMPLES}回）</span>
          <strong class="mono metric-val">{formatSignedMs(meanOffsetMs)}</strong>
        </div>
        <div class="metric-box">
          <span class="stat-label">直近タップ</span>
          <strong class="mono metric-val">{formatSignedMs(latestOffsetMs)}</strong>
        </div>
      </div>

      {#if meanOffsetMs !== null}
        <p class="ops-hint">
          ホストURL補正の目安:
          <code>?audioOffsetMs={Math.max(-300, Math.min(500, meanOffsetMs))}</code>
        </p>
      {/if}
    </section>
  </div>

  <details class="dev-tools no-print">
    <summary>開発用モックUI / 診断</summary>

    <header class="app-header">
      <h2>MorseRhythm 仮UI</h2>
      <p class="test-banner" role="note">
        模擬モード: 実通信・実音声は未実装（テスト用のインメモリ接続）
      </p>

      <fieldset class="mode">
        <legend>モード</legend>
        <label>
          <input
            checked={mode === "mock"}
            onchange={() => setMode("mock")}
            type="radio"
            value="mock"
          />
          模擬モード
        </label>
        <label>
          <input
            checked={mode === "device"}
            onchange={() => setMode("device")}
            type="radio"
            value="device"
          />
          実端末モード
        </label>
      </fieldset>
      <p class="mode-description">{MODE_DESCRIPTIONS[mode]}</p>

      {#if mode === "device"}
        <div class="actions">
          <label
            ><input bind:group={deviceRole} type="radio" value="host" /> ホスト</label
          >
          <label
            ><input bind:group={deviceRole} type="radio" value="participant" />
            参加者</label
          >
          {#if deviceRole === "participant"}
            <label
              >部屋コード <input
                bind:value={deviceCode}
                maxlength="6"
                size="8"
              /></label
            >
          {/if}
          <button
            disabled={deviceStatus === "connecting"}
            onclick={() => setMode("device")}
            type="button"
          >
            {deviceStatus === "connecting" ? "接続中…" : "実通信で接続"}
          </button>
          {#if deviceStatus === "error"}<span class="start-reason"
              >接続失敗（CONNECTION_FAILED）</span
            >{/if}
        </div>
      {/if}
    </header>

    <main class="dev-main">
      <HostPanel
        onAddParticipant={() => {
          battle.addParticipant();
          refresh();
        }}
        onCreateRoom={() => run(() => battle.createRoom())}
        onEnableAudio={() => run(() => battle.enableAudio())}
        onReadyAll={() => run(() => battle.readyAll())}
        onRunPerfect={() => run(() => battle.runPerfectBattle(8, 10))}
        onStart={() => run(() => battle.start())}
        onSubmitAll={() => run(() => battle.submitAllPerfect())}
        startReason={startReason()}
        status={battleStatus}
        view={hostView}
      />
      <ParticipantPanel
        {inputCount}
        {inputHeld}
        onInputEdge={handleInputEdge}
        onJoin={() => run(() => battle.joinParticipant(selectedIndex))}
        onReady={() => run(() => battle.readyParticipant(selectedIndex))}
        onSelect={selectParticipant}
        onSubmitEmpty={() => run(() => battle.submitEmpty(selectedIndex))}
        onSubmitPerfect={() => run(() => battle.submitPerfect(selectedIndex))}
        onSubmitReal={submitReal}
        {selectedIndex}
        status={battleStatus}
        view={participantView}
      />
      <RealRoomPanel />
      <DiagnosticsPanel
        {clockNowMs}
        {config}
        measured={deviceDiagnostics}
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
    </main>

    <footer class="app-footer">
      <p>
        この画面はロジック層を確認するための仮UIです。表示はテキスト・ボタン・表だけで、値はテスト表示です。
      </p>
    </footer>
  </details>
</div>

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

  .ops-shell {
    max-width: 1040px;
    margin: 0 auto;
    padding: 20px 16px 40px;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .ops-card {
    background: #fff;
    border: 1px solid #d6d3d1;
    border-radius: 14px;
    padding: 20px;
  }

  .ops-header {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: flex-start;
    gap: 12px;
    margin-bottom: 16px;
  }

  .ops-header h1 {
    margin: 0 0 4px;
    font-size: 1.4rem;
  }

  .ops-subtitle {
    margin: 0;
    color: #57534e;
    font-size: 0.9rem;
  }

  .ops-header-links {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .ops-link {
    color: #1d4ed8;
    font-weight: 600;
    text-decoration: none;
  }

  .ops-link:hover {
    text-decoration: underline;
  }

  .ops-auth {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    margin-bottom: 12px;
    padding: 12px;
    border: 1px solid #f59e0b;
    border-radius: 10px;
    background: #fffbeb;
  }

  .ops-auth-label {
    display: flex;
    align-items: center;
    gap: 8px;
    font-weight: 600;
  }

  .ops-auth-label input {
    padding: 8px 10px;
    border: 1px solid #a8a29e;
    border-radius: 8px;
    font: inherit;
    min-width: 220px;
  }

  .ops-banner {
    margin: 0 0 12px;
    padding: 10px 12px;
    border-radius: 8px;
    font-weight: 600;
    font-size: 0.92rem;
  }

  .ops-banner-error {
    background: #fef2f2;
    border: 1px solid #fca5a5;
    color: #991b1b;
  }

  .ops-banner-ok {
    background: #ecfdf5;
    border: 1px solid #6ee7b7;
    color: #065f46;
  }

  .ops-room-picker {
    margin-bottom: 12px;
  }

  .ops-room-picker select {
    margin-left: 8px;
    padding: 6px 10px;
    border: 1px solid #a8a29e;
    border-radius: 8px;
    font: inherit;
  }

  .ops-status-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 12px;
    margin-bottom: 16px;
  }

  @media (width < 820px) {
    .ops-status-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  @media (width < 520px) {
    .ops-status-grid {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  .stat-tile {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 12px 14px;
    border: 1px solid #e7e5e4;
    border-radius: 10px;
    background: #fafaf9;
  }

  .stat-label {
    font-size: 0.78rem;
    font-weight: 700;
    color: #78716c;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .stat-code {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 1.6rem;
    letter-spacing: 0.12em;
  }

  .stat-sub {
    font-size: 0.82rem;
    color: #57534e;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  }

  .badge-row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 2px;
  }

  .badge {
    display: inline-block;
    padding: 2px 10px;
    border-radius: 999px;
    font-size: 0.78rem;
    font-weight: 700;
  }

  .badge-ok {
    background: #dcfce7;
    color: #166534;
  }

  .badge-warn {
    background: #fef3c7;
    color: #92400e;
  }

  .badge-muted {
    background: #e7e5e4;
    color: #57534e;
  }

  .hp-bar {
    height: 8px;
    border-radius: 999px;
    background: #e7e5e4;
    overflow: hidden;
    margin-top: 4px;
  }

  .hp-fill {
    height: 100%;
    background: #dc2626;
    transition: width 180ms ease;
  }

  .ops-controls {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 12px;
    margin-bottom: 20px;
  }

  @media (width < 640px) {
    .ops-controls {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  .ops-btn {
    padding: 10px 16px;
    border-radius: 10px;
    border: 1px solid transparent;
    font: inherit;
    font-weight: 700;
    cursor: pointer;
    touch-action: manipulation;
  }

  .ops-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  .ops-btn-large {
    min-height: 54px;
    font-size: 1.05rem;
  }

  .ops-btn-sm {
    padding: 6px 12px;
    font-size: 0.85rem;
    border-radius: 8px;
  }

  .ops-btn-primary {
    background: #1d4ed8;
    color: #fff;
  }

  .ops-btn-primary:enabled:hover {
    background: #1e40af;
  }

  .ops-btn-warning {
    background: #d97706;
    color: #fff;
  }

  .ops-btn-warning:enabled:hover {
    background: #b45309;
  }

  .ops-btn-danger {
    background: #dc2626;
    color: #fff;
  }

  .ops-btn-danger:enabled:hover {
    background: #b91c1c;
  }

  .ops-btn-secondary {
    background: #f5f5f4;
    border-color: #a8a29e;
    color: #1c1917;
  }

  .ops-btn-secondary:enabled:hover {
    background: #e7e5e4;
  }

  .ops-btn-tap {
    background: #0f766e;
    color: #fff;
  }

  .ops-btn-tap:enabled:hover {
    background: #115e59;
  }

  .ops-section-head {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    margin-bottom: 10px;
  }

  .ops-section-head h2 {
    margin: 0;
    font-size: 1.1rem;
  }

  .poll-meta {
    font-size: 0.82rem;
    color: #78716c;
  }

  .table-wrap {
    overflow-x: auto;
  }

  .ops-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.94rem;
  }

  .ops-table th,
  .ops-table td {
    padding: 10px 8px;
    border-top: 1px solid #e7e5e4;
    text-align: left;
    vertical-align: middle;
  }

  .ops-table thead th {
    border-top: none;
    border-bottom: 2px solid #d6d3d1;
    color: #57534e;
    font-size: 0.85rem;
  }

  .mono {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  }

  .ops-empty {
    margin: 8px 0 0;
    color: #78716c;
  }

  .ops-subgrid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
  }

  @media (width < 820px) {
    .ops-subgrid {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  .qr-card-body {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: 8px;
    padding: 12px 8px;
  }

  .qr-title {
    margin: 0;
    font-size: 1.25rem;
    font-weight: 800;
  }

  .qr-frame {
    width: 220px;
    max-width: 100%;
  }

  .qr-frame :global(svg) {
    display: block;
    width: 100%;
    height: auto;
  }

  .qr-code-label {
    margin: 4px 0 0;
    font-size: 0.85rem;
    color: #57534e;
    font-weight: 700;
  }

  .qr-giant-code {
    margin: 0;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 3rem;
    font-weight: 900;
    letter-spacing: 0.16em;
    line-height: 1.1;
  }

  .qr-url {
    margin: 0;
    font-size: 0.8rem;
    color: #57534e;
    word-break: break-all;
  }

  .speaker-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    margin: 14px 0;
  }

  .speaker-metrics {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }

  .metric-box {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 10px 12px;
    border: 1px solid #e7e5e4;
    border-radius: 10px;
    background: #fafaf9;
  }

  .metric-val {
    font-size: 1.35rem;
  }

  .ops-hint {
    margin: 10px 0 0;
    font-size: 0.85rem;
    color: #57534e;
  }

  .ops-hint code {
    padding: 2px 6px;
    border-radius: 6px;
    background: #f5f5f4;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  }

  /* 折りたたみ式の開発用モックUI */
  .dev-tools {
    background: #fff;
    border: 1px solid #d6d3d1;
    border-radius: 14px;
    padding: 12px 16px;
  }

  .dev-tools > summary {
    cursor: pointer;
    font-weight: 700;
    color: #57534e;
    padding: 4px 0;
  }

  .app-header {
    padding: 16px 0 8px;
  }

  .app-header h2 {
    margin: 0 0 6px;
    font-size: 1.25rem;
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

  .dev-main {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
  }

  .dev-main :global(> section:last-child) {
    grid-column: 1 / -1;
  }

  @media (width < 760px) {
    .dev-main {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  .dev-main :global(section) {
    margin: 0;
    padding: 16px;
    border: 1px solid #d6d3d1;
    border-radius: 12px;
    background: #fff;
  }

  .dev-tools :global(.panel-heading) {
    margin: 0 0 8px;
    font-size: 1.125rem;
  }

  .dev-tools :global(.test-badge) {
    margin-left: 8px;
    padding: 1px 8px;
    border-radius: 999px;
    background: #fef3c7;
    color: #92400e;
    font-size: 0.75rem;
    font-weight: 600;
    vertical-align: middle;
  }

  .dev-tools :global(.panel-status) {
    margin: 0 0 12px;
    color: #57534e;
  }

  .dev-tools :global(.actions) {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin: 0 0 8px;
  }

  .dev-tools :global(.actions button) {
    padding: 8px 16px;
    border: 1px solid #a8a29e;
    border-radius: 8px;
    background: #e7e5e4;
    color: #78716c;
    font: inherit;
    cursor: not-allowed;
  }

  .dev-tools :global(.actions button:enabled) {
    border-color: #1d4ed8;
    background: #1d4ed8;
    color: #fff;
    cursor: pointer;
  }

  .dev-tools :global(.actions button:enabled:hover) {
    background: #1e40af;
  }

  .dev-tools :global(.press-button) {
    min-width: 240px;
    min-height: 96px;
    font-size: 1.25rem;
  }

  .dev-tools :global(.hint) {
    margin: 0 0 12px;
    color: #78716c;
    font-size: 0.875rem;
  }

  .dev-tools :global(.panel-section table) {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.9375rem;
  }

  .dev-tools :global(.panel-section caption) {
    margin-bottom: 6px;
    color: #57534e;
    font-size: 0.875rem;
    text-align: left;
  }

  .dev-tools :global(.panel-section th),
  .dev-tools :global(.panel-section td) {
    padding: 6px 8px;
    border-top: 1px solid #e7e5e4;
    text-align: left;
    vertical-align: top;
  }

  .dev-tools :global(.panel-section thead th) {
    border-bottom: 1px solid #a8a29e;
    color: #57534e;
  }

  .dev-tools :global(.panel-section th[scope="row"]) {
    width: 48%;
    font-weight: 500;
    color: #57534e;
  }

  .dev-tools :global(.unimplemented) {
    color: #78716c;
  }

  .app-footer {
    padding: 12px 0 4px;
    color: #57534e;
    font-size: 0.875rem;
  }

  @media print {
    :global(body) {
      background: #fff;
    }

    .no-print {
      display: none !important;
    }

    .ops-shell {
      max-width: none;
      padding: 0;
    }

    .ops-subgrid {
      display: block;
    }

    .qr-print-card {
      border: 2px solid #1c1917;
      border-radius: 16px;
      padding: 32px;
      margin: 0 auto;
      max-width: 520px;
      page-break-inside: avoid;
    }

    .qr-frame {
      width: 300px;
    }

    .qr-giant-code {
      font-size: 4.5rem;
    }
  }
</style>
