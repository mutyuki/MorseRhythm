<script lang="ts">
  import type {
    GameView,
    JudgementCounts,
    NoteJudgedEvent,
    PresentationEvent,
  } from "@morse/application";
  import { onMount } from "svelte";

  import { connectRealClient } from "../bootstrap/real-client.js";
  import AvailabilityAction from "../ui/AvailabilityAction.svelte";
  import EnemyShape from "../ui/EnemyShape.svelte";
  import MorseSymbolStrip from "../ui/MorseSymbolStrip.svelte";
  import ResultFrame from "../ui/ResultFrame.svelte";
  import SeatGrid from "../ui/SeatGrid.svelte";
  import Stage from "../ui/Stage.svelte";
  import { ENEMY_RETURN_BEATS, LASER_BEATS, ENEMY_START_X, ENEMY_Y, exampleEnemyX, returningEnemyX } from "../ui/enemy-motion.js";
  import { exampleRadius, symbolScale } from "../ui/metrics.js";
  import { JUDGE_DURATIONS } from "../ui/judge.js";
  import { seatStatus } from "../ui/seat-states.js";
  import {
    aggregateCounts,
    beatIndexOf,
    countInDigitOf,
    damageText,
    type HostScene,
    resultLabel,
    roundCounterText,
    startReasonText,
    summaryText,
    timedSceneOf,
    turnBadgeOf,
    verdictSummary,
  } from "./host-view.js";

  const RECONNECT_INITIAL_MS = 1000;
  const RECONNECT_MAX_MS = 8000;
  const IMPACT_SPARKS = [
    { angle: 0.15, inner: 28, outer: 118 },
    { angle: 0.72, inner: 34, outer: 144 },
    { angle: 1.28, inner: 26, outer: 112 },
    { angle: 1.92, inner: 32, outer: 138 },
    { angle: 2.52, inner: 28, outer: 126 },
    { angle: 3.24, inner: 30, outer: 140 },
    { angle: 3.86, inner: 24, outer: 116 },
    { angle: 4.48, inner: 36, outer: 148 },
    { angle: 5.12, inner: 28, outer: 122 },
    { angle: 5.74, inner: 32, outer: 136 },
  ] as const;

  let view = $state<GameView | null>(null);
  let error = $state<string | null>(null);
  let forbidden = $state(false);
  let reconnecting = $state(false);
  let reconnectDelayMs = $state(RECONNECT_INITIAL_MS);
  let reconnectAttempt = 0;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let connectGeneration = 0;
  let connecting = false;
  let serverClock: (() => number) | null = null;
  let bundle = $state<Awaited<ReturnType<typeof connectRealClient>> | null>(null);
  let controller = $state<Awaited<
    ReturnType<typeof connectRealClient>
  >["controller"] | null>(null);
  let stop: (() => void) | null = null;
  let stopEffects: (() => void) | null = null;
  let now = $state(performance.now());
  let feedback = $state<Record<string, { verdict: "perfect" | "close" | "miss"; expiresAtMs: number; roundId: string | null }>>({});
  let verdictSeq = $state<Record<string, number>>({});
  let busy = $state(false);
  let fault = $state<string | null>(null);
  let disconnected = $state(false);
  let damage = $state<number | null>(null);
  let denominator = $state<number | null>(null);
  let comboStreak = $state<number | undefined>(undefined);
  let damageMultiplier = $state<number | undefined>(undefined);
  let syncBonus = $state<boolean | undefined>(undefined);
  let counts = $state<JudgementCounts | null>(null);
  let hpb = $state<number | null>(null);

  let beams = $state<{playerId: string; score: number}[]>([]);
  let returnAtMs = $state<number | null>(null);
  let returnBeatMs = $state(500);
  let returnHpAfter = $state(1000);
  let returnTimer: ReturnType<typeof setTimeout> | null = null;
  let returnedToLobby = $state(false);
  let clockOffsetMs = $state(0);
  let hitImpact = $state(false);
  let hitTimer: ReturnType<typeof setTimeout> | null = null;
  let perfectStreak = $state(0);
  let callout = $state<string | null>(null);
  let calloutTimer: ReturnType<typeof setTimeout> | null = null;
  let hpTrailPercent = $state(100);
  let hpTrailTimer: ReturnType<typeof setTimeout> | null = null;
  let goFlash = $state(false);
  let goFlashSeq = $state(0);
  let goFlashTimer: ReturnType<typeof setTimeout> | null = null;
  let prevScene: HostScene | null = null;
  let wakeLock: WakeLockSentinel | null = null;
  let mounted = true;

  function isForbiddenError(err: unknown): boolean {
    return (
      (err as { status?: number } | null | undefined)?.status === 403 ||
      String(err).includes("403")
    );
  }

  function clearReconnectTimer() {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  }

  function teardownClient() {
    stop?.();
    stop = null;
    stopEffects?.();
    stopEffects = null;
    controller?.dispose();
    controller = null;
    bundle = null;
    serverClock = null;
  }

  function scheduleReconnect() {
    if (!mounted || forbidden || reconnectTimer || connecting) {
      return;
    }
    const delay = Math.min(
      RECONNECT_MAX_MS,
      RECONNECT_INITIAL_MS * 2 ** reconnectAttempt
    );
    reconnectDelayMs = delay;
    reconnecting = true;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      reconnectAttempt = Math.min(reconnectAttempt + 1, 3);
      void connectHost();
    }, delay);
  }

  async function connectHost() {
    if (!mounted || forbidden || connecting) {
      return;
    }
    clearReconnectTimer();
    connecting = true;
    const gen = ++connectGeneration;
    teardownClient();
    let shouldRetry = false;
    try {
      const connected = await connectRealClient({
        origin: window.location.origin,
        role: "host",
      });
      if (!mounted || gen !== connectGeneration) {
        connected.controller.dispose();
        return;
      }
      error = null;
      forbidden = false;
      reconnecting = false;
      reconnectAttempt = 0;
      reconnectDelayMs = RECONNECT_INITIAL_MS;
      bundle = connected;
      controller = connected.controller;
      serverClock = () => connected.diagnostics().clockOffsetMs ?? 0;
      stop = connected.controller.subscribe(() => {
        const next = connected.view();
        if (next.battleId !== view?.battleId) {
          clearRoundDisplay();
          perfectStreak = 0;
          feedback = {};
          verdictSeq = {};
          if (next.battleId !== null) {
            disconnected = false;
          }
        }
        if (next.phase === "lobby") {
          returnedToLobby = false;
          perfectStreak = 0;
        }
        view = next;
        if (next.connection === "offline") {
          scheduleReconnect();
        } else if (next.connection === "online") {
          clearReconnectTimer();
          reconnecting = false;
          reconnectAttempt = 0;
          reconnectDelayMs = RECONNECT_INITIAL_MS;
        }
      });
      stopEffects = connected.subscribeEffects((event: PresentationEvent) => {
        handleEffect(event);
      });
      const initialView = connected.view();
      view = initialView;
      if (initialView.connection === "offline") {
        shouldRetry = true;
      }
    } catch (err) {
      if (!mounted || gen !== connectGeneration) {
        return;
      }
      if (isForbiddenError(err)) {
        forbidden = true;
        error = null;
        reconnecting = false;
        clearReconnectTimer();
        return;
      }
      error = "サーバーへ接続できません";
      shouldRetry = true;
    } finally {
      if (gen === connectGeneration) {
        connecting = false;
      }
    }
    if (shouldRetry && mounted && gen === connectGeneration) {
      scheduleReconnect();
    }
  }

  function manualReconnect() {
    if (forbidden || connecting) {
      return;
    }
    clearReconnectTimer();
    reconnectAttempt = 0;
    reconnectDelayMs = RECONNECT_INITIAL_MS;
    reconnecting = true;
    void connectHost();
  }

  async function acquireWakeLock() {
    if (
      !mounted ||
      typeof navigator === "undefined" ||
      !("wakeLock" in navigator) ||
      typeof document === "undefined" ||
      document.visibilityState !== "visible"
    ) {
      return;
    }
    if (wakeLock && !wakeLock.released) {
      return;
    }
    try {
      const sentinel = await navigator.wakeLock.request("screen");
      if (!mounted) {
        void sentinel.release().catch(() => undefined);
        return;
      }
      wakeLock = sentinel;
      sentinel.addEventListener("release", () => {
        if (wakeLock === sentinel) {
          wakeLock = null;
        }
      });
    } catch {
      // Wake Lock未対応・権限拒否時はそのまま進行する
    }
  }

  function releaseWakeLock() {
    const current = wakeLock;
    wakeLock = null;
    if (current && !current.released) {
      void current.release().catch(() => undefined);
    }
  }

  const serverNowMs = $derived(performance.timeOrigin + now + clockOffsetMs);
  const scene = $derived(timedSceneOf(view, serverNowMs));
  const players = $derived<GameView["players"]>(view ? view.players : []);
  const verdicts = $derived(Object.fromEntries(players.flatMap((player) => {
    const judged = feedback[player.playerId];
    return judged && judged.expiresAtMs > now && judged.roundId === view?.roundId && seatStatus(player) === "normal"
      ? [[player.playerId, judged.verdict]] : [];
  })));
  const example = $derived(view?.round?.example ?? null);
  const inputWindow = $derived(view?.round?.inputWindow ?? null);
  const unitMs = $derived(60_000 / (view?.round?.bpm ?? 120) / 4);
  const startReason = $derived(
    startReasonText(view?.availabilityReasons?.startBattle, players.filter((player) => player.connection === "online").length)
  );
  const connectedPlayers = $derived(players.filter((player) => player.connection === "online"));
  const enemyShape = $derived.by(() => {
    const hash = [...(view?.battleId ?? "")].reduce((sum, character) => sum + character.charCodeAt(0), 0);
    return (["square", "triangle", "circle"] as const)[hash % 3] ?? "square";
  });
  const exampleStartMs = $derived(inputWindow ? inputWindow.startsAtServerMonoMs - (example?.frameUnits ?? 0) * unitMs : 0);
  const trailUnits = $derived(Math.max(0, (serverNowMs - exampleStartMs) / unitMs));
  const patternUnits = $derived(example?.notes.reduce((end, note) => Math.max(end, note.startUnits + note.durationUnits), 0) ?? 0);
  const returnDurationMs = $derived(returnBeatMs * ENEMY_RETURN_BEATS);
  const laserDurationMs = $derived(returnBeatMs * LASER_BEATS);
  const returnElapsedMs = $derived(returnAtMs === null ? returnDurationMs : Math.max(0, now - returnAtMs));
  const returning = $derived(returnAtMs !== null && returnElapsedMs < returnDurationMs);
  const visibleEnemyHp = $derived(returning && hpb !== null ? hpb + (returnHpAfter - hpb) * Math.min(1, returnElapsedMs / 500) : view?.boss.hp ?? 1000);
  const hpRatio = $derived(view && view.boss.maxHp > 0 ? Math.min(1, Math.max(0, visibleEnemyHp / view.boss.maxHp)) : 0);
  const hpRounded = $derived(Math.max(0, Math.round(visibleEnemyHp)));
  const bossEnraged = $derived(view !== null && view.boss.maxHp > 0 && hpRatio > 0 && hpRatio < 0.3);
  const turnBadge = $derived(turnBadgeOf(scene, returning));
  const beatIndex = $derived(beatIndexOf(view, serverNowMs));
  const countInDigit = $derived(returning ? null : countInDigitOf(view, serverNowMs));
  const roundLabel = $derived(roundCounterText(view?.round?.completedRounds, view?.round?.maxRounds));
  const playheadUnits = $derived(
    scene === "perform" && inputWindow && !returning
      ? Math.max(0, (serverNowMs - inputWindow.startsAtServerMonoMs) / unitMs)
      : null
  );

  const elapsed = $derived(now);

  function clearRoundDisplay() {
    if (returnTimer) {
      clearTimeout(returnTimer);
      returnTimer = null;
    }
    if (hitTimer) {
      clearTimeout(hitTimer);
      hitTimer = null;
    }
    if (calloutTimer) {
      clearTimeout(calloutTimer);
      calloutTimer = null;
    }
    beams = [];
    damage = null;
    denominator = null;
    comboStreak = undefined;
    damageMultiplier = undefined;
    syncBonus = undefined;
    counts = null;
    hpb = null;
    returnAtMs = null;
    hitImpact = false;
    callout = null;
  }

  function notesStarted(notes: readonly { startUnits: number }[], fromMs: number) {
    const current = performance.timeOrigin + elapsed + clockOffsetMs;
    return notes.filter((note) => fromMs + note.startUnits * unitMs <= current)
      .length;
  }

  const exampleElapsedUnits = $derived(
    scene === "example" && example ? (serverNowMs - exampleStartMs) / unitMs : -1
  );
  const enemySounding = $derived(
    scene === "example" &&
      example !== null &&
      example.notes.some(
        (note) =>
          exampleElapsedUnits >= note.startUnits &&
          exampleElapsedUnits < note.startUnits + note.durationUnits
      )
  );
  const coreRadius = $derived(
    scene === "example" && example
      ? exampleRadius(example.notes, exampleElapsedUnits, patternUnits)
      : symbolScale(patternUnits) / 5
  );
  const activeNotes = $derived.by(() => {
    if (!example || !inputWindow) {
      return 0;
    }
    void view?.revision;
    return notesStarted(example.notes, inputWindow.startsAtServerMonoMs);
  });

  $effect(() => {
    const nextPercent = hpRatio * 100;
    if (nextPercent >= hpTrailPercent) {
      if (hpTrailTimer) {
        clearTimeout(hpTrailTimer);
        hpTrailTimer = null;
      }
      hpTrailPercent = nextPercent;
      return;
    }
    if (hpTrailTimer) {
      clearTimeout(hpTrailTimer);
    }
    hpTrailTimer = setTimeout(() => {
      hpTrailPercent = nextPercent;
      hpTrailTimer = null;
    }, 280);
  });

  $effect(() => {
    const current = scene;
    if (prevScene === "example" && current === "perform") {
      goFlash = true;
      goFlashSeq += 1;
      if (goFlashTimer) {
        clearTimeout(goFlashTimer);
      }
      goFlashTimer = setTimeout(() => {
        goFlash = false;
        goFlashTimer = null;
      }, 450);
    }
    prevScene = current;
  });

  onMount(() => {
    mounted = true;
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void acquireWakeLock();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    void acquireWakeLock();
    const timer = setInterval(() => {
      now = performance.now();
      clockOffsetMs = serverClock?.() ?? 0;
    }, 16);
    void connectHost();
    return () => {
      mounted = false;
      connectGeneration += 1;
      document.removeEventListener("visibilitychange", onVisibilityChange);
      releaseWakeLock();
      clearInterval(timer);
      clearReconnectTimer();
      if (returnTimer) clearTimeout(returnTimer);
      if (hitTimer) clearTimeout(hitTimer);
      if (calloutTimer) clearTimeout(calloutTimer);
      if (hpTrailTimer) clearTimeout(hpTrailTimer);
      if (goFlashTimer) clearTimeout(goFlashTimer);
      teardownClient();
    };
  });

  function handleEffect(event: PresentationEvent) {
    if (event.type === "note_judged") {
      const judged = event as NoteJudgedEvent;
      feedback = { ...feedback, [judged.playerId]: { verdict: judged.verdict, expiresAtMs: performance.now() + JUDGE_DURATIONS[judged.verdict], roundId: view?.roundId ?? null } };
      verdictSeq = { ...verdictSeq, [judged.playerId]: (verdictSeq[judged.playerId] ?? 0) + 1 };
      return;
    }
    if (event.type === "round_resolved") {
      damage = event.result.damage;
      denominator = event.result.denominator ?? event.result.scores.length;
      comboStreak = event.result.comboStreak;
      damageMultiplier = event.result.damageMultiplier;
      syncBonus = event.result.syncBonus;
      hpb = event.result.hpBefore;
      returnHpAfter = event.result.hpAfter;
      returnBeatMs = 60_000 / (view?.round?.bpm ?? 120);
      returnAtMs = performance.now();
      now = returnAtMs;
      beams = event.result.scores.map((score) => ({ playerId: score.playerId, score: score.score }));
      feedback = Object.fromEntries(event.result.scores.map((score) => [score.playerId, { verdict: verdictSummary(score.counts), expiresAtMs: now + 1200, roundId: view?.roundId ?? null }]));
      const nextSeq = { ...verdictSeq };
      for (const score of event.result.scores) {
        nextSeq[score.playerId] = (nextSeq[score.playerId] ?? 0) + 1;
      }
      verdictSeq = nextSeq;
      counts = aggregateCounts(event.result.scores);
      if (event.result.damage > 0) {
        if (hitTimer) clearTimeout(hitTimer);
        hitImpact = true;
        hitTimer = setTimeout(() => {
          hitImpact = false;
          hitTimer = null;
        }, 320);
      }
      const allPerfect =
        event.result.scores.length > 0 &&
        event.result.scores.every(
          (score) =>
            score.counts.miss + score.counts.extra + score.counts.close === 0 &&
            score.counts.perfect > 0
        );
      perfectStreak = allPerfect ? perfectStreak + 1 : 0;
      let nextCallout: string | null = null;
      if (allPerfect && perfectStreak >= 2) {
        nextCallout = `${perfectStreak}連続パーフェクト！`;
      } else if (allPerfect) {
        nextCallout = "全員パーフェクト！";
      } else if (
        event.result.syncBonus &&
        (event.result.comboStreak ?? 0) >= 2
      ) {
        nextCallout = `${event.result.comboStreak}コンボ・シンクロ！`;
      } else if (event.result.syncBonus) {
        nextCallout = "シンクロボーナス！";
      } else if ((event.result.comboStreak ?? 0) >= 2) {
        nextCallout = `${event.result.comboStreak}コンボ！`;
      } else if (event.result.damage >= 80) {
        nextCallout = "大ダメージ！";
      }
      if (calloutTimer) {
        clearTimeout(calloutTimer);
        calloutTimer = null;
      }
      callout = nextCallout;
      if (nextCallout) {
        calloutTimer = setTimeout(() => {
          callout = null;
          calloutTimer = null;
        }, returnBeatMs * ENEMY_RETURN_BEATS);
      }
      if (returnTimer) clearTimeout(returnTimer);
      returnTimer = setTimeout(() => {
        clearRoundDisplay();
      }, returnBeatMs * ENEMY_RETURN_BEATS);
      return;
    }
    if (event.type === "battle_won" || event.type === "battle_lost") {
      return;
    }
    if (event.type === "battle_ended") {
      disconnected = event.reason === "host_disconnected";
      return;
    }
    if (event.type === "runtime_fault") {
      fault = event.code;
    }
  }

  async function start() {
    if (!controller || busy || view?.connection === "offline") {
      return;
    }
    void acquireWakeLock();
    busy = true;
    try {
      if (view?.availability.enableHostAudio) {
        const audio = await controller.enableAudio();
        if (!audio.ok) {
          fault = "AUDIO_UNAVAILABLE";
          return;
        }
      } else {
        if (!(await bundle?.prepareAudio())) {
          fault = "AUDIO_UNAVAILABLE";
          return;
        }
        await bundle?.clockReady();
      }
      const started = await controller.start();
      if (!started.ok) {
        fault = started.error;
      } else {
        returnedToLobby = false;
        disconnected = false;
        perfectStreak = 0;
        feedback = {};
        verdictSeq = {};
        fault = null;
        clearRoundDisplay();
      }
    } finally {
      busy = false;
    }
  }

  const enemyX = $derived.by(() => {
    if (returning) return returningEnemyX(returnElapsedMs, returnBeatMs);
    if (scene === "example") return exampleEnemyX(trailUnits, patternUnits, example?.frameUnits ?? 32);
    if (scene === "count_in" || scene === "entry") {
      return ENEMY_START_X;
    }
    return 1010;
  });
</script>

<Stage>
  {#if forbidden}
    <section class="forbidden" role="alert">
      <h1 class="forbidden-title">ここはホスト画面です</h1>
      <p class="forbidden-desc">参加者の方は参加ページまたは会場のQRコードから参加してください。</p>
      <a class="forbidden-link" href="/join">参加ページへ移動</a>
    </section>
  {:else if error}
    <section class="error" role="alert">
      <p class="error-title">{error}</p>
      {#if reconnecting}
        <p class="error-sub">自動再接続を試みています…（{Math.round(reconnectDelayMs / 1000)}秒後）</p>
      {/if}
      <button class="reconnect-btn" type="button" onclick={manualReconnect}>再接続</button>
    </section>
  {/if}

  {#if !forbidden && !error && (!view || scene === "lobby" || returnedToLobby)}
    <section class="lobby">
      <header class="lobby-header">
        <h1 class="lobby-title">MORSE RHYTHM</h1>
        <p class="lobby-count">
          参加中 <span class="lobby-count-num">{connectedPlayers.length}</span> / 8 人
        </p>
      </header>
      <div class="seats">
        <SeatGrid players={connectedPlayers} {verdicts} {verdictSeq} />
      </div>
      <div class="lobby-rules" aria-label="あそびかた">
        <div class="rule-card rule-step-1">
          <span class="rule-num">①</span>
          <span class="rule-text">お手本をきく</span>
        </div>
        <span class="rule-arrow" aria-hidden="true">→</span>
        <div class="rule-card rule-step-2">
          <span class="rule-num">②</span>
          <div class="rule-body">
            <span class="rule-text">おなじリズムで押す</span>
            <span class="rule-sub">（● 短 / ━━ 長）</span>
          </div>
        </div>
        <span class="rule-arrow" aria-hidden="true">→</span>
        <div class="rule-card rule-step-3">
          <span class="rule-num">③</span>
          <span class="rule-text">みんなで攻撃！</span>
        </div>
      </div>
      <div class="lobby-attract" aria-hidden="true">
        <svg class="attract-svg" viewBox="0 0 640 88">
          <line class="attract-baseline" x1="80" y1="68" x2="560" y2="68" />
          <line class="attract-tick" x1="80" y1="62" x2="80" y2="74" />
          <line class="attract-tick" x1="200" y1="62" x2="200" y2="74" />
          <line class="attract-tick" x1="320" y1="62" x2="320" y2="74" />
          <line class="attract-tick" x1="440" y1="62" x2="440" y2="74" />
          <line class="attract-tick" x1="560" y1="62" x2="560" y2="74" />
          <circle class="attract-sym attract-s1" cx="95" cy="36" r="14" />
          <rect class="attract-sym attract-s2" x="140" y="22" width="90" height="28" rx="14" />
          <circle class="attract-sym attract-s3" cx="335" cy="36" r="14" />
          <rect class="attract-sym attract-s4" x="380" y="22" width="90" height="28" rx="14" />
          <g class="attract-playhead-group">
            <line class="attract-playhead-glow" x1="80" y1="10" x2="80" y2="78" />
            <line class="attract-playhead" x1="80" y1="10" x2="80" y2="78" />
          </g>
        </svg>
      </div>
      <div class="start">
        <AvailabilityAction
          enabled={(view?.availability.startBattle ?? false) && view?.connection !== "offline"}
          label="開始"
          onaction={start}
          pending={busy}
          reason={view?.connection === "offline" ? "接続が切れました。自動再接続中…" : startReason}
        />
      </div>
    </section>
  {:else if !forbidden && !error && view}
    <section class="battle">
      {#if goFlash}
        {#key goFlashSeq}
          <div class="go-flash" aria-hidden="true"></div>
        {/key}
      {/if}

      {#if scene !== "ended" || returning}
      <header class="hud" aria-label="進行状況">
        <div class="hud-left">
          <span class={['turn-badge', `tone-${turnBadge.tone}`]}>{turnBadge.label}</span>
          <div class="beat-dots" aria-hidden="true">
            {#each [0, 1, 2, 3] as dot}
              <span class={['beat-dot', `tone-${turnBadge.tone}`, { active: beatIndex === dot, accent: dot === 0 }]}></span>
            {/each}
          </div>
        </div>
        <div class={['hud-center', { enraged: bossEnraged }]} aria-label={`ボスHP ${hpRounded} / ${view.boss.maxHp}`}>
          <div class={['hp-track', { enraged: bossEnraged }]}>
            <div class="hp-trail" style={`width:${hpTrailPercent}%`}></div>
            <div class="hp-fill" style={`width:${hpRatio * 100}%`}></div>
          </div>
          <span class="hp-text">HP {hpRounded} / {view.boss.maxHp}</span>
        </div>
        <div class="hud-right">
          <span class="round-counter">{roundLabel}</span>
        </div>
      </header>

      {#if bossEnraged}
        <p class="enrage-pill" role="status">ピンチ！あと少し！</p>
      {/if}

      <div
        class={['enemy-wrap', { example: scene === "example", hit: hitImpact, perform: scene === "perform" || scene === "collect" || scene === "attack" }]}
        style={`left:${enemyX}px;top:${ENEMY_Y - 230}px`}
      >
        <EnemyShape
          {coreRadius}
          enraged={bossEnraged}
          hp={visibleEnemyHp}
          maxHp={view.boss.maxHp}
          shape={enemyShape}
          sounding={enemySounding}
          trackRadius={symbolScale(patternUnits) / 2}
        />
      </div>
      {/if}

      {#if scene === "count_in" && !returning && countInDigit !== null}
        {#key countInDigit}
          <div class="countdown" aria-live="off">
            <span class="countdown-ring" aria-hidden="true"></span>
            <span class="countdown-digit">{countInDigit}</span>
          </div>
        {/key}
      {/if}

      {#if example && !returning && (scene === "example" || scene === "perform" || scene === "collect")}
        {@const hasKanji = Boolean(example.displayText && example.displayText !== example.reading)}
        <div class={['reading', { active: scene !== "example" }]}>
          {#if example.difficulty}
            <span class={['difficulty-badge', `diff-${example.difficulty}`]}>
              {example.difficulty === "easy" ? "初級" : "中級"}
            </span>
          {/if}
          {#if hasKanji}
            <span class="word-main">{example.displayText}</span>
            <span class="word-furigana">（{example.reading}）</span>
          {:else}
            <span class="word-main">{example.reading}</span>
          {/if}
        </div>
        <div class="strip">
          <MorseSymbolStrip
            karaokeIndex={scene === "perform" || scene === "collect" ? activeNotes : -1}
            notes={example.notes}
            {playheadUnits}
            revealUnits={scene === "example" ? trailUnits : null}
            units={patternUnits}
          />
        </div>
      {/if}

      {#if damage !== null}
        {#key returnAtMs}
          <p class="damage">{damageText(damage, denominator, { comboStreak, damageMultiplier, syncBonus })}</p>
        {/key}
      {/if}
      {#if counts}
        {#key returnAtMs}
          <p class="summary" data-verdict={verdictSummary(counts) === "miss" ? "bad" : "good"}>
            {summaryText(counts)}
          </p>
        {/key}
      {/if}
      {#if callout}
        {#key callout}
          <p class="callout" role="status">{callout}</p>
        {/key}
      {/if}

      {#if returning}
        {@const impactScale = Math.max(0.35, Math.min(1.5, ((damage ?? 0) / 100) * 1.15 + 0.35))}
        {@const wave1 = Math.min(1, returnElapsedMs / Math.max(1, returnBeatMs * 1.35))}
        {@const wave2 = Math.max(0, Math.min(1, (returnElapsedMs - returnBeatMs * 0.25) / Math.max(1, returnBeatMs * 1.35)))}
        {@const sparkProgress = Math.min(1, returnElapsedMs / Math.max(1, returnBeatMs * 1.05))}
        <svg class="beam-layer" viewBox="0 0 1280 720" aria-hidden="true">
          {#each beams as beam, index (beam.playerId)}
            {@const playerIndex = players.findIndex((player) => player.playerId === beam.playerId)}
            {@const player = players[playerIndex]}
            {@const col = playerIndex % 4}
            {@const row = Math.floor(playerIndex / 4)}
            {@const sourceX = 78 + col * 299.5}
            {@const sourceY = 595 + row * 70}
            {@const scoreRatio = Math.max(0, Math.min(1, beam.score / 100))}
            {@const beamElapsed = returnElapsedMs - index * returnBeatMs / 12}
            {@const muzzleProgress = Math.min(1, Math.max(0, beamElapsed / Math.max(1, returnBeatMs * 0.45)))}
            {#if player && seatStatus(player) === "normal" && beamElapsed >= 0 && returnElapsedMs < laserDurationMs}
              {@const fadeOpacity = Math.min(1, (laserDurationMs - returnElapsedMs) / (returnBeatMs / 2))}
              <g opacity={fadeOpacity}>
                <line
                  class="beam-glow"
                  x1={sourceX}
                  y1={sourceY}
                  x2={enemyX}
                  y2={ENEMY_Y}
                  opacity={0.18 + scoreRatio * 0.42}
                  stroke-width={18 + scoreRatio * 22}
                />
                <line
                  class="beam-core"
                  x1={sourceX}
                  y1={sourceY}
                  x2={enemyX}
                  y2={ENEMY_Y}
                  stroke-width={6 + scoreRatio * 18}
                />
                <circle
                  class="muzzle-ring"
                  cx={sourceX}
                  cy={sourceY}
                  r={14 + muzzleProgress * 22}
                  opacity={(1 - muzzleProgress) * (0.45 + scoreRatio * 0.45)}
                />
                <circle
                  class="muzzle-core"
                  cx={sourceX}
                  cy={sourceY}
                  r={9 + scoreRatio * 10 + (1 - muzzleProgress) * 8}
                  opacity={0.65 + scoreRatio * 0.35}
                />
              </g>
            {/if}
          {/each}

          {#if returnElapsedMs < laserDurationMs}
            {@const impactFade = Math.min(1, (laserDurationMs - returnElapsedMs) / (returnBeatMs / 2))}
            <g opacity={impactFade}>
              <circle
                class="impact-core"
                cx={enemyX}
                cy={ENEMY_Y}
                r={18 + (1 - wave1) * 34 * impactScale}
                opacity={(1 - wave1 * 0.7) * 0.85}
              />
              <circle
                class="shockwave"
                cx={enemyX}
                cy={ENEMY_Y}
                r={24 + wave1 * 170 * impactScale}
                opacity={(1 - wave1) * 0.85}
              />
              {#if wave2 > 0}
                <circle
                  class="shockwave secondary"
                  cx={enemyX}
                  cy={ENEMY_Y}
                  r={16 + wave2 * 136 * impactScale}
                  opacity={(1 - wave2) * 0.65}
                />
              {/if}
              {#each IMPACT_SPARKS as spark}
                {@const distStart = (spark.inner + sparkProgress * (spark.outer * 0.62)) * impactScale}
                {@const distEnd = (spark.inner + 18 + sparkProgress * spark.outer) * impactScale}
                <line
                  class="impact-spark"
                  x1={enemyX + Math.cos(spark.angle) * distStart}
                  y1={ENEMY_Y + Math.sin(spark.angle) * distStart}
                  x2={enemyX + Math.cos(spark.angle) * distEnd}
                  y2={ENEMY_Y + Math.sin(spark.angle) * distEnd}
                  opacity={(1 - sparkProgress) * 0.9}
                />
              {/each}
            </g>
          {/if}
        </svg>

        {#if damage !== null && damage > 0}
          {#key returnAtMs}
            <p
              class="damage-pop"
              style={`left:${Math.max(140, Math.min(1140, enemyX))}px;top:${ENEMY_Y - 125}px`}
              aria-hidden="true"
            >
              -{Math.round(damage)}
            </p>
          {/key}
        {/if}
      {/if}

      {#if scene !== "ended" || returning}
      <p class="morse-legend" aria-hidden="true">● トン（短） ━━ ツー（長）</p>
      <div class="seats bottom">
        <SeatGrid {players} showScore={true} {verdicts} {verdictSeq} />
      </div>
      {/if}

    </section>

    {#if scene === "ended" && !returning && !returnedToLobby}
      <ResultFrame
        battleSummary={view.battleSummary}
        maxRounds={view.battleSummary?.maxRounds}
        outcome={resultLabel(view.outcome, disconnected)}
        players={players.map((player) => ({
          ...player,
          totalScore: player.totalScore,
        }))}
        totalScore={players.reduce((sum, player) => sum + player.totalScore, 0)}
      />
      <div class="restart">
        <AvailabilityAction
          enabled={true}
          label="受付に戻る"
          onaction={() => {
            returnedToLobby = true;
            disconnected = false;
            perfectStreak = 0;
            clearRoundDisplay();
          }}
          pending={busy}
          reason=""
        />
      </div>
    {/if}
  {/if}

  {#if !forbidden && view?.connection === "offline"}
    <div class="offline" role="alert">
      <span>接続が切れました。自動再接続中…（{Math.round(reconnectDelayMs / 1000)}秒間隔）</span>
      <button class="offline-retry" type="button" onclick={manualReconnect}>再接続</button>
    </div>
  {/if}

  {#if fault}
    <p class="fault">実行エラー: {fault}</p>
  {/if}
</Stage>

<style>
  .lobby, .battle { position: absolute; inset: 0; }
  .lobby-header {
    position: absolute;
    left: 40px;
    right: 40px;
    top: 24px;
    height: 52px;
    display: flex;
    align-items: baseline;
    justify-content: space-between;
  }
  .lobby-title {
    margin: 0;
    font-size: 36px;
    line-height: 1;
    letter-spacing: 0.08em;
    color: var(--mr-ink);
  }
  .lobby-count {
    margin: 0;
    font-size: 24px;
    line-height: 1;
    color: var(--mr-player);
    font-variant-numeric: tabular-nums;
  }
  .lobby-count-num { font-size: 32px; color: var(--mr-ink); }
  .seats { position: absolute; left: 40px; top: 80px; width: 1200px; }
  .lobby .seats { top: 96px; }
  .seats.bottom { top: 560px; }
  .lobby-rules {
    position: absolute;
    left: 40px;
    right: 40px;
    top: 268px;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 16px;
  }
  .rule-card {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 18px 24px;
    border: 2px solid rgba(255, 255, 255, 0.25);
    border-radius: 18px;
    background: rgba(255, 255, 255, 0.05);
    animation: rule-highlight 6s ease-in-out infinite;
  }
  .rule-step-1 { animation-delay: 0s; }
  .rule-step-2 { animation-delay: 2s; }
  .rule-step-3 { animation-delay: 4s; }
  @keyframes rule-highlight {
    0%, 34%, 100% {
      border-color: rgba(255, 255, 255, 0.25);
      background: rgba(255, 255, 255, 0.05);
      box-shadow: none;
      transform: translateY(0);
    }
    8%, 24% {
      border-color: var(--mr-player);
      background: color-mix(in srgb, var(--mr-player) 14%, rgba(255, 255, 255, 0.06));
      box-shadow: 0 0 22px color-mix(in srgb, var(--mr-player) 36%, transparent);
      transform: translateY(-2px);
    }
  }
  .rule-body { display: flex; flex-direction: column; gap: 4px; }
  .rule-num { font-size: 30px; line-height: 1; color: var(--mr-player); }
  .rule-text { font-size: 26px; line-height: 1.2; color: var(--mr-ink); white-space: nowrap; }
  .rule-sub { font-size: 22px; line-height: 1.2; color: var(--mr-hit); white-space: nowrap; }
  .rule-arrow { font-size: 30px; color: rgba(255, 255, 255, 0.55); }
  .lobby-attract {
    position: absolute;
    left: 40px;
    right: 40px;
    top: 416px;
    height: 104px;
    display: flex;
    align-items: center;
    justify-content: center;
    pointer-events: none;
  }
  .attract-svg {
    width: 640px;
    height: 88px;
    display: block;
    overflow: visible;
  }
  .attract-baseline {
    stroke: var(--mr-line);
    stroke-width: 2;
    opacity: 0.22;
  }
  .attract-tick {
    stroke: var(--mr-line);
    stroke-width: 2;
    stroke-linecap: round;
    opacity: 0.36;
  }
  .attract-sym {
    fill: rgba(255, 255, 255, 0.32);
    animation-duration: 2s;
    animation-timing-function: linear;
    animation-iteration-count: infinite;
  }
  .attract-s1 { animation-name: attract-lit-1; }
  .attract-s2 { animation-name: attract-lit-2; }
  .attract-s3 { animation-name: attract-lit-3; }
  .attract-s4 { animation-name: attract-lit-4; }
  @keyframes attract-lit-1 {
    0%, 94% {
      fill: var(--mr-hit);
      filter: drop-shadow(0 0 10px var(--mr-hit));
    }
    97%, 100% {
      fill: rgba(255, 255, 255, 0.32);
      filter: none;
    }
  }
  @keyframes attract-lit-2 {
    0%, 12% {
      fill: rgba(255, 255, 255, 0.32);
      filter: none;
    }
    13%, 94% {
      fill: var(--mr-hit);
      filter: drop-shadow(0 0 10px var(--mr-hit));
    }
    97%, 100% {
      fill: rgba(255, 255, 255, 0.32);
      filter: none;
    }
  }
  @keyframes attract-lit-3 {
    0%, 49% {
      fill: rgba(255, 255, 255, 0.32);
      filter: none;
    }
    50%, 94% {
      fill: var(--mr-hit);
      filter: drop-shadow(0 0 10px var(--mr-hit));
    }
    97%, 100% {
      fill: rgba(255, 255, 255, 0.32);
      filter: none;
    }
  }
  @keyframes attract-lit-4 {
    0%, 62% {
      fill: rgba(255, 255, 255, 0.32);
      filter: none;
    }
    63%, 94% {
      fill: var(--mr-hit);
      filter: drop-shadow(0 0 10px var(--mr-hit));
    }
    97%, 100% {
      fill: rgba(255, 255, 255, 0.32);
      filter: none;
    }
  }
  .attract-playhead-group {
    animation: attract-sweep 2s linear infinite;
  }
  @keyframes attract-sweep {
    from { transform: translateX(0); }
    to { transform: translateX(480px); }
  }
  .attract-playhead-glow {
    stroke: var(--mr-hit);
    stroke-width: 9;
    stroke-linecap: round;
    opacity: 0.28;
  }
  .attract-playhead {
    stroke: var(--mr-hit);
    stroke-width: 3;
    stroke-linecap: round;
    filter: drop-shadow(0 0 8px var(--mr-hit));
  }
  .start { position: absolute; left: 50%; bottom: 40px; transform: translateX(-50%); }
  .go-flash {
    position: absolute;
    inset: 0;
    z-index: 9;
    pointer-events: none;
    box-shadow:
      inset 0 0 90px 18px color-mix(in srgb, var(--mr-hit) 68%, transparent),
      inset 0 0 24px 4px var(--mr-hit);
    animation: go-vignette-flash 450ms ease-out forwards;
  }
  @keyframes go-vignette-flash {
    0% { opacity: 0; }
    18% { opacity: 1; }
    100% { opacity: 0; }
  }
  .hud {
    position: absolute;
    left: 40px;
    right: 40px;
    top: 14px;
    min-height: 54px;
    z-index: 10;
    display: grid;
    grid-template-columns: auto 1fr auto;
    align-items: center;
    gap: 16px;
    pointer-events: none;
  }
  .hud-left {
    display: flex;
    align-items: center;
    gap: 14px;
    justify-self: start;
    padding: 4px 16px 4px 6px;
    border-radius: 999px;
    background: rgba(0, 0, 0, 0.78);
    border: 1px solid rgba(255, 255, 255, 0.24);
  }
  .turn-badge {
    font-size: 26px;
    font-weight: 900;
    line-height: 1.1;
    white-space: nowrap;
    padding: 6px 18px;
    border-radius: 999px;
    color: var(--mr-ink);
    background: rgba(255, 255, 255, 0.14);
  }
  .turn-badge.tone-example {
    background: color-mix(in srgb, var(--mr-player) 24%, rgba(0, 0, 0, 0.72));
    border: 2px solid var(--mr-player);
    color: var(--mr-ink);
  }
  .turn-badge.tone-perform {
    background: var(--mr-hit);
    color: var(--mr-bg);
    box-shadow: 0 0 18px color-mix(in srgb, var(--mr-hit) 60%, transparent);
  }
  .turn-badge.tone-attack {
    background: var(--mr-enemy);
    color: var(--mr-ink);
    box-shadow: 0 0 18px color-mix(in srgb, var(--mr-enemy) 60%, transparent);
  }
  .beat-dots { display: flex; align-items: center; gap: 8px; }
  .beat-dot {
    width: 11px;
    height: 11px;
    border-radius: 50%;
    background: rgba(255, 255, 255, 0.28);
    transition: transform 80ms ease-out, background-color 80ms ease-out;
  }
  .beat-dot.accent { width: 13px; height: 13px; }
  .beat-dot.active {
    background: var(--mr-ink);
    transform: scale(1.3);
  }
  .beat-dot.active.tone-perform { background: var(--mr-hit); }
  .beat-dot.active.tone-attack { background: var(--mr-enemy); }
  .hud-center {
    display: flex;
    align-items: center;
    gap: 14px;
    justify-self: center;
    padding: 8px 20px;
    border-radius: 999px;
    background: rgba(0, 0, 0, 0.78);
    border: 2px solid rgba(255, 255, 255, 0.24);
  }
  .hud-center.enraged {
    border-color: var(--mr-judge-miss);
    animation: hp-enrage-pulse 720ms ease-in-out infinite alternate;
  }
  @keyframes hp-enrage-pulse {
    from {
      border-color: var(--mr-judge-miss);
      box-shadow: 0 0 14px color-mix(in srgb, var(--mr-judge-miss) 75%, transparent);
    }
    to {
      border-color: var(--mr-hit);
      box-shadow: 0 0 24px color-mix(in srgb, var(--mr-hit) 70%, transparent);
    }
  }
  .hp-track {
    position: relative;
    width: 300px;
    height: 20px;
    border-radius: 10px;
    background: rgba(255, 255, 255, 0.16);
    overflow: hidden;
  }
  .hp-track.enraged {
    box-shadow: 0 0 12px color-mix(in srgb, var(--mr-judge-miss) 65%, transparent);
  }
  .hp-trail {
    position: absolute;
    inset: 0 auto 0 0;
    border-radius: 10px;
    background: var(--mr-hit);
    transition: width 520ms ease-out;
  }
  .hp-fill {
    position: relative;
    height: 100%;
    border-radius: 10px;
    background: var(--mr-enemy);
  }
  .hp-text {
    font-size: 24px;
    line-height: 1;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
    color: var(--mr-ink);
  }
  .hud-right {
    justify-self: end;
    padding: 8px 18px;
    border-radius: 999px;
    background: rgba(0, 0, 0, 0.78);
    border: 1px solid rgba(255, 255, 255, 0.24);
  }
  .round-counter {
    font-size: 24px;
    line-height: 1;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
    color: var(--mr-ink);
  }
  .enrage-pill {
    position: absolute;
    left: 50%;
    top: 76px;
    transform: translateX(-50%);
    margin: 0;
    z-index: 10;
    padding: 5px 18px;
    border-radius: 999px;
    background: rgba(0, 0, 0, 0.84);
    border: 2px solid var(--mr-judge-miss);
    color: var(--mr-hit);
    font-size: 22px;
    line-height: 1.2;
    white-space: nowrap;
    pointer-events: none;
    animation: hp-enrage-pulse 720ms ease-in-out infinite alternate;
  }
  .countdown {
    position: absolute;
    left: 760px;
    top: 250px;
    transform: translate(-50%, -50%);
    width: 180px;
    height: 180px;
    display: grid;
    place-items: center;
    z-index: 6;
    pointer-events: none;
  }
  .countdown-ring {
    position: absolute;
    inset: 0;
    border-radius: 50%;
    border: 5px solid var(--mr-hit);
    box-shadow: 0 0 24px color-mix(in srgb, var(--mr-hit) 60%, transparent);
    animation: count-ring-expand 440ms ease-out forwards;
  }
  .countdown-digit {
    font-size: 124px;
    line-height: 1;
    color: var(--mr-hit);
    text-shadow: 0 0 28px rgba(255, 240, 30, 0.6);
    animation: count-pulse 260ms ease-out;
  }
  @keyframes count-ring-expand {
    from {
      opacity: 0.85;
      transform: scale(0.55);
    }
    to {
      opacity: 0;
      transform: scale(1.65);
    }
  }
  @keyframes count-pulse {
    from {
      opacity: 0.4;
      transform: scale(1.28);
    }
    to {
      opacity: 1;
      transform: scale(1);
    }
  }
  .enemy-wrap {
    position: absolute;
    top: 20px;
    width: 460px;
    height: 460px;
    transform: translateX(-50%);
    z-index: 2;
  }
  .enemy-wrap.hit {
    filter: brightness(2);
    animation: enemy-hit-shake 320ms ease-out;
  }
  @keyframes enemy-hit-shake {
    0% { transform: translateX(-50%) translate(0, 0); }
    20% { transform: translateX(-50%) translate(-14px, -6px); }
    40% { transform: translateX(-50%) translate(14px, 5px); }
    60% { transform: translateX(-50%) translate(-9px, 4px); }
    80% { transform: translateX(-50%) translate(6px, -3px); }
    100% { transform: translateX(-50%) translate(0, 0); }
  }
  .reading {
    position: absolute;
    left: 50px;
    top: 486px;
    margin: 0;
    z-index: 4;
    display: inline-flex;
    align-items: baseline;
    gap: 12px;
    font-size: 48px;
    line-height: 1;
    color: var(--mr-ink);
    text-shadow: 0 2px 10px rgba(0, 0, 0, 0.85);
  }
  .reading.active {
    color: var(--mr-hit);
    text-shadow:
      0 0 18px rgba(255, 240, 30, 0.65),
      0 2px 10px rgba(0, 0, 0, 0.85);
  }
  .difficulty-badge {
    align-self: center;
    padding: 5px 14px;
    border-radius: 999px;
    font-size: 20px;
    line-height: 1.1;
    letter-spacing: 0.06em;
    white-space: nowrap;
    text-shadow: none;
  }
  .difficulty-badge.diff-easy {
    border: 2px solid color-mix(in srgb, var(--mr-player) 80%, transparent);
    background: color-mix(in srgb, var(--mr-player) 16%, rgba(0, 0, 0, 0.78));
    color: var(--mr-player);
  }
  .difficulty-badge.diff-normal {
    border: 2px solid color-mix(in srgb, var(--mr-enemy) 85%, transparent);
    background: color-mix(in srgb, var(--mr-enemy) 18%, rgba(0, 0, 0, 0.78));
    color: var(--mr-enemy);
  }
  .word-main {
    font-size: 48px;
    line-height: 1;
  }
  .word-furigana {
    font-size: 28px;
    line-height: 1;
    opacity: 0.88;
  }
  .strip { position: absolute; inset: 0; pointer-events: none; }
  .damage {
    position: absolute;
    left: 50px;
    top: 88px;
    margin: 0;
    z-index: 6;
    padding: 8px 22px;
    border-radius: 999px;
    background: rgba(0, 0, 0, 0.78);
    border: 2px solid color-mix(in srgb, var(--mr-hit) 55%, transparent);
    font-size: 42px;
    line-height: 1.1;
    color: var(--mr-hit);
    text-shadow: 0 2px 12px rgba(0, 0, 0, 0.9);
    pointer-events: none;
    animation: stat-pop 260ms cubic-bezier(0.22, 1.25, 0.36, 1);
  }
  .summary {
    position: absolute;
    left: 50px;
    top: 158px;
    margin: 0;
    z-index: 6;
    padding: 6px 18px;
    border-radius: 999px;
    background: rgba(0, 0, 0, 0.78);
    border: 1px solid rgba(255, 255, 255, 0.22);
    font-size: 22px;
    line-height: 1.2;
    text-shadow: 0 2px 10px rgba(0, 0, 0, 0.9);
    pointer-events: none;
    animation: stat-pop 280ms cubic-bezier(0.22, 1.25, 0.36, 1);
  }
  .summary[data-verdict="good"] { color: var(--mr-judge-perfect); }
  .summary[data-verdict="bad"] { color: var(--mr-judge-miss); }
  @keyframes stat-pop {
    from {
      opacity: 0;
      transform: scale(0.86) translateY(6px);
    }
    to {
      opacity: 1;
      transform: scale(1) translateY(0);
    }
  }
  .callout {
    position: absolute;
    left: 50px;
    top: 206px;
    margin: 0;
    z-index: 7;
    padding: 6px 18px;
    border-radius: 999px;
    background: rgba(0, 0, 0, 0.78);
    border: 2px solid var(--mr-hit);
    font-size: 26px;
    line-height: 1.2;
    color: var(--mr-hit);
    text-shadow: 0 0 14px rgba(255, 240, 30, 0.55);
    pointer-events: none;
    animation: callout-pop 280ms ease-out;
  }
  @keyframes callout-pop {
    from {
      opacity: 0;
      transform: scale(0.84) translateY(8px);
    }
    to {
      opacity: 1;
      transform: scale(1) translateY(0);
    }
  }
  .damage-pop {
    position: absolute;
    margin: 0;
    z-index: 8;
    transform: translate(-50%, -50%);
    font-size: 64px;
    line-height: 1;
    font-variant-numeric: tabular-nums;
    color: var(--mr-hit);
    text-shadow:
      0 0 24px color-mix(in srgb, var(--mr-hit) 75%, transparent),
      0 4px 14px rgba(0, 0, 0, 0.95);
    pointer-events: none;
    animation: float-damage-pop 950ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
  }
  @keyframes float-damage-pop {
    0% {
      opacity: 0;
      transform: translate(-50%, -25%) scale(0.6);
    }
    20% {
      opacity: 1;
      transform: translate(-50%, -62%) scale(1.18);
    }
    40% {
      opacity: 1;
      transform: translate(-50%, -72%) scale(1);
    }
    100% {
      opacity: 0;
      transform: translate(-50%, -120%) scale(0.95);
    }
  }
  .morse-legend {
    position: absolute;
    right: 40px;
    top: 506px;
    margin: 0;
    z-index: 4;
    padding: 6px 16px;
    border-radius: 999px;
    background: rgba(0, 0, 0, 0.72);
    border: 1px solid rgba(255, 255, 255, 0.22);
    font-size: 22px;
    line-height: 1.2;
    letter-spacing: 0.04em;
    color: rgba(255, 255, 255, 0.9);
    pointer-events: none;
    white-space: nowrap;
  }
  .beam-layer { position: absolute; inset: 0; width: 1280px; height: 720px; z-index: 3; pointer-events: none; }
  .beam-layer .beam-core { stroke: var(--mr-ink); stroke-linecap: round; }
  .beam-layer .beam-glow { stroke: var(--mr-hit); stroke-linecap: round; }
  .beam-layer .muzzle-core {
    fill: var(--mr-ink);
    filter: drop-shadow(0 0 10px var(--mr-player));
  }
  .beam-layer .muzzle-ring {
    fill: none;
    stroke: var(--mr-player);
    stroke-width: 4;
  }
  .beam-layer .impact-core {
    fill: var(--mr-hit);
    filter: drop-shadow(0 0 18px var(--mr-hit));
  }
  .beam-layer .shockwave {
    fill: none;
    stroke: var(--mr-hit);
    stroke-width: 6;
  }
  .beam-layer .shockwave.secondary {
    stroke: var(--mr-ink);
    stroke-width: 3;
  }
  .beam-layer .impact-spark {
    stroke: var(--mr-hit);
    stroke-width: 5;
    stroke-linecap: round;
  }
  .restart {
    z-index: 20;
    position: absolute;
    left: 50%;
    bottom: 24px;
    transform: translateX(-50%);
  }
  .offline {
    z-index: 35;
    position: absolute;
    left: 0;
    right: 0;
    top: 0;
    margin: 0;
    padding: 10px 20px;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 16px;
    background: var(--mr-enemy);
    color: var(--mr-ink);
    font-size: 22px;
  }
  .offline-retry {
    padding: 6px 18px;
    border-radius: 999px;
    border: 2px solid var(--mr-ink);
    background: rgba(0, 0, 0, 0.28);
    color: var(--mr-ink);
    font-size: 18px;
    font-weight: 900;
    cursor: pointer;
  }
  .fault {
    z-index: 30;
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    margin: 0;
    padding: 8px 16px;
    background: var(--mr-enemy);
    color: var(--mr-ink);
    font-size: 20px;
  }
  .error,
  .forbidden {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 18px;
    padding: 40px;
    text-align: center;
    box-sizing: border-box;
  }
  .error-title,
  .forbidden-title {
    margin: 0;
    font-size: 40px;
    line-height: 1.2;
    color: var(--mr-ink);
  }
  .error-sub,
  .forbidden-desc {
    margin: 0;
    font-size: 24px;
    line-height: 1.4;
    color: rgba(255, 255, 255, 0.82);
  }
  .reconnect-btn,
  .forbidden-link {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    margin-top: 8px;
    padding: 16px 36px;
    border-radius: var(--mr-radius-button);
    border: 0;
    background: var(--mr-player);
    color: var(--mr-bg);
    font-size: 24px;
    font-weight: 900;
    text-decoration: none;
    cursor: pointer;
  }
  @media (prefers-reduced-motion: reduce) {
    .rule-card,
    .attract-sym,
    .attract-playhead-group,
    .go-flash,
    .hud-center.enraged,
    .enrage-pill,
    .countdown-ring,
    .countdown-digit,
    .enemy-wrap.hit,
    .damage,
    .summary,
    .callout,
    .damage-pop {
      animation: none;
    }
    .hp-trail {
      transition: none;
    }
    .attract-sym {
      fill: var(--mr-hit);
    }
  }
</style>
