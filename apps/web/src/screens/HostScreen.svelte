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
    resultLabel,
    roundCounterText,
    startReasonText,
    summaryText,
    timedSceneOf,
    turnBadgeOf,
    verdictSummary,
  } from "./host-view.js";

  let view = $state<GameView | null>(null);
  let error = $state<string | null>(null);
  let bundle = $state<Awaited<ReturnType<typeof connectRealClient>> | null>(null);
  let controller = $state<Awaited<
    ReturnType<typeof connectRealClient>
  >["controller"] | null>(null);
  let stop: (() => void) | null = null;
  let stopEffects: (() => void) | null = null;
  let now = $state(performance.now());
  let feedback = $state<Record<string, { verdict: "perfect" | "close" | "miss"; expiresAtMs: number; roundId: string | null }>>({});
  let busy = $state(false);
  let fault = $state<string | null>(null);
  let disconnected = $state(false);
  let damage = $state<number | null>(null);
  let denominator = $state<number | null>(null);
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
  let wakeLock: WakeLockSentinel | null = null;
  let mounted = true;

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

  const coreRadius = $derived(
    scene === "example" && example
      ? exampleRadius(example.notes, (serverNowMs - exampleStartMs) / unitMs, patternUnits)
      : symbolScale(patternUnits) / 5
  );
  const activeNotes = $derived.by(() => {
    if (!example || !inputWindow) {
      return 0;
    }
    void view?.revision;
    return notesStarted(example.notes, inputWindow.startsAtServerMonoMs);
  });

  onMount(() => {
    mounted = true;
    let disposed = false;
    let serverClock: (() => number) | null = null;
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
    void (async () => {
      try {
        const connected = await connectRealClient({
          origin: window.location.origin,
          role: "host",
        });
        if (disposed) {
          connected.controller.dispose();
          return;
        }
        bundle = connected;
        controller = connected.controller;
        serverClock = () => connected.diagnostics().clockOffsetMs ?? 0;
        stop = connected.controller.subscribe(() => {
          const next = connected.view();
          if (next.battleId !== view?.battleId) {
            clearRoundDisplay();
            perfectStreak = 0;
            feedback = {};
            if (next.battleId !== null) {
              disconnected = false;
            }
          }
          if (next.phase === "lobby") {
            returnedToLobby = false;
            perfectStreak = 0;
          }
          view = next;
        });
        stopEffects = connected.subscribeEffects((event: PresentationEvent) => {
          handleEffect(event);
        });
        view = connected.view();
      } catch {
        error = "サーバーへ接続できません";
      }
    })();
    return () => {
      mounted = false;
      disposed = true;
      document.removeEventListener("visibilitychange", onVisibilityChange);
      releaseWakeLock();
      clearInterval(timer);
      if (returnTimer) clearTimeout(returnTimer);
      if (hitTimer) clearTimeout(hitTimer);
      if (calloutTimer) clearTimeout(calloutTimer);
      stop?.();
      stopEffects?.();
      controller?.dispose();
    };
  });

  function handleEffect(event: PresentationEvent) {
    if (event.type === "note_judged") {
      const judged = event as NoteJudgedEvent;
      feedback = { ...feedback, [judged.playerId]: { verdict: judged.verdict, expiresAtMs: performance.now() + JUDGE_DURATIONS[judged.verdict], roundId: view?.roundId ?? null } };
      return;
    }
    if (event.type === "round_resolved") {
      damage = event.result.damage;
      denominator = event.result.denominator ?? event.result.scores.length;
      hpb = event.result.hpBefore;
      returnHpAfter = event.result.hpAfter;
      returnBeatMs = 60_000 / (view?.round?.bpm ?? 120);
      returnAtMs = performance.now();
      now = returnAtMs;
      beams = event.result.scores.map((score) => ({ playerId: score.playerId, score: score.score }));
      feedback = Object.fromEntries(event.result.scores.map((score) => [score.playerId, { verdict: verdictSummary(score.counts), expiresAtMs: now + 1200, roundId: view?.roundId ?? null }]));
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
      } else if (!(await bundle?.prepareAudio())) {
        fault = "AUDIO_UNAVAILABLE";
        return;
      }
      const started = await controller.start();
      if (!started.ok) {
        fault = started.error;
      } else {
        returnedToLobby = false;
        disconnected = false;
        perfectStreak = 0;
        feedback = {};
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
  {#if error}
    <p class="error">{error}</p>
  {/if}

  {#if !error && (!view || scene === "lobby" || returnedToLobby)}
    <section class="lobby">
      <header class="lobby-header">
        <h1 class="lobby-title">MORSE RHYTHM</h1>
        <p class="lobby-count">
          参加中 <span class="lobby-count-num">{connectedPlayers.length}</span> / 8 人
        </p>
      </header>
      <div class="seats">
        <SeatGrid players={connectedPlayers} {verdicts} />
      </div>
      <div class="lobby-rules" aria-label="あそびかた">
        <div class="rule-card">
          <span class="rule-num">①</span>
          <span class="rule-text">お手本をきく</span>
        </div>
        <span class="rule-arrow" aria-hidden="true">→</span>
        <div class="rule-card">
          <span class="rule-num">②</span>
          <div class="rule-body">
            <span class="rule-text">おなじリズムで押す</span>
            <span class="rule-sub">（● 短 / ━━ 長）</span>
          </div>
        </div>
        <span class="rule-arrow" aria-hidden="true">→</span>
        <div class="rule-card">
          <span class="rule-num">③</span>
          <span class="rule-text">みんなで攻撃！</span>
        </div>
      </div>
      <div class="start">
        <AvailabilityAction
          enabled={(view?.availability.startBattle ?? false) && view?.connection !== "offline"}
          label="開始"
          onaction={start}
          pending={busy}
          reason={view?.connection === "offline" ? "接続が切れました。再読み込みしてください" : startReason}
        />
      </div>
    </section>
  {:else if view}
    <section class="battle">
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
        <div class="hud-center" aria-label={`ボスHP ${hpRounded} / ${view.boss.maxHp}`}>
          <div class="hp-track">
            <div class="hp-fill" style={`width:${hpRatio * 100}%`}></div>
          </div>
          <span class="hp-text">HP {hpRounded} / {view.boss.maxHp}</span>
        </div>
        <div class="hud-right">
          <span class="round-counter">{roundLabel}</span>
        </div>
      </header>

      <div
        class={['enemy-wrap', { example: scene === "example", hit: hitImpact, perform: scene === "perform" || scene === "collect" || scene === "attack" }]}
        style={`left:${enemyX}px;top:${ENEMY_Y - 230}px`}
      >
        <EnemyShape
          {coreRadius}
          trackRadius={symbolScale(patternUnits) / 2}
          hp={visibleEnemyHp}
          maxHp={view.boss.maxHp}
          shape={enemyShape}
        />
      </div>
      {/if}

      {#if scene === "count_in" && !returning && countInDigit !== null}
        {#key countInDigit}
          <p class="countdown" aria-live="off">{countInDigit}</p>
        {/key}
      {/if}

      {#if example && !returning && (scene === "example" || scene === "perform" || scene === "collect")}
        <p class={['reading', { active: scene !== "example" }]}>
          {example.reading}
        </p>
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
        <p class="damage">{damageText(damage, denominator)}</p>
      {/if}
      {#if counts}
        <p class="summary" data-verdict={verdictSummary(counts) === "miss" ? "bad" : "good"}>
          {summaryText(counts)}
        </p>
      {/if}
      {#if callout}
        {#key callout}
          <p class="callout" role="status">{callout}</p>
        {/key}
      {/if}

      {#if returning}
        <svg class="beam-layer" viewBox="0 0 1280 720" aria-hidden="true">
          {#each beams as beam, index (beam.playerId)}
            {@const playerIndex = players.findIndex((player) => player.playerId === beam.playerId)}
            {@const player = players[playerIndex]}
            {@const sourceX = 82 + (playerIndex % 4) * 300}
            {@const sourceY = 595 + Math.floor(playerIndex / 4) * 70}
            {@const beamElapsed = returnElapsedMs - index * returnBeatMs / 12}
            {#if player && seatStatus(player) === "normal" && beamElapsed >= 0 && returnElapsedMs < laserDurationMs}
              <g opacity={Math.min(1, (laserDurationMs - returnElapsedMs) / (returnBeatMs / 2))}>
                <line class="beam-glow" x1={sourceX} y1={sourceY} x2={enemyX} y2={ENEMY_Y} stroke-width={18 + beam.score / 100 * 18} />
                <line x1={sourceX} y1={sourceY} x2={enemyX} y2={ENEMY_Y} stroke-width={6 + beam.score / 100 * 18} />
              </g>
            {/if}
          {/each}
        </svg>
      {/if}

      {#if scene !== "ended" || returning}
      <p class="morse-legend" aria-hidden="true">● トン（短） ━━ ツー（長）</p>
      <div class="seats bottom">
        <SeatGrid {players} showScore={true} {verdicts} />
      </div>
      {/if}

    </section>

    {#if scene === "ended" && !returning && !returnedToLobby}
      <ResultFrame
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

  {#if view?.connection === "offline"}
    <p class="offline" role="alert">接続が切れました。再読み込みしてください</p>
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
    top: 306px;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 16px;
  }
  .rule-card {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 20px 24px;
    border: 2px solid rgba(255, 255, 255, 0.25);
    border-radius: 18px;
    background: rgba(255, 255, 255, 0.05);
  }
  .rule-body { display: flex; flex-direction: column; gap: 4px; }
  .rule-num { font-size: 30px; line-height: 1; color: var(--mr-player); }
  .rule-text { font-size: 26px; line-height: 1.2; color: var(--mr-ink); white-space: nowrap; }
  .rule-sub { font-size: 22px; line-height: 1.2; color: var(--mr-hit); white-space: nowrap; }
  .rule-arrow { font-size: 30px; color: rgba(255, 255, 255, 0.55); }
  .start { position: absolute; left: 50%; bottom: 40px; transform: translateX(-50%); }
  .hud {
    position: absolute;
    left: 40px;
    right: 40px;
    top: 16px;
    height: 46px;
    z-index: 10;
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    gap: 16px;
    pointer-events: none;
  }
  .hud-left {
    display: flex;
    align-items: center;
    gap: 14px;
    justify-self: start;
    padding: 6px 16px;
    border-radius: 999px;
    background: rgba(0, 0, 0, 0.72);
    border: 1px solid rgba(255, 255, 255, 0.22);
  }
  .turn-badge {
    font-size: 22px;
    line-height: 1.1;
    white-space: nowrap;
    color: var(--mr-ink);
  }
  .turn-badge.tone-perform { color: var(--mr-hit); }
  .turn-badge.tone-attack { color: var(--mr-enemy); }
  .beat-dots { display: flex; align-items: center; gap: 8px; }
  .beat-dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: rgba(255, 255, 255, 0.25);
    transition: transform 80ms ease-out, background-color 80ms ease-out;
  }
  .beat-dot.accent { width: 12px; height: 12px; }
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
    padding: 6px 18px;
    border-radius: 999px;
    background: rgba(0, 0, 0, 0.72);
    border: 1px solid rgba(255, 255, 255, 0.22);
  }
  .hp-track {
    width: 240px;
    height: 14px;
    border-radius: 7px;
    background: rgba(255, 255, 255, 0.16);
    overflow: hidden;
  }
  .hp-fill {
    height: 100%;
    border-radius: 7px;
    background: var(--mr-enemy);
  }
  .hp-text {
    font-size: 20px;
    line-height: 1;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
    color: var(--mr-ink);
  }
  .hud-right {
    justify-self: end;
    padding: 6px 16px;
    border-radius: 999px;
    background: rgba(0, 0, 0, 0.72);
    border: 1px solid rgba(255, 255, 255, 0.22);
  }
  .round-counter {
    font-size: 20px;
    line-height: 1;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
    color: var(--mr-ink);
  }
  .countdown {
    position: absolute;
    left: 410px;
    top: 240px;
    transform: translateY(-50%);
    margin: 0;
    z-index: 6;
    font-size: 120px;
    line-height: 1;
    color: var(--mr-hit);
    text-shadow: 0 0 28px rgba(255, 240, 30, 0.55);
    pointer-events: none;
    animation: count-pulse 260ms ease-out;
  }
  @keyframes count-pulse {
    from {
      opacity: 0.4;
      transform: translateY(-50%) scale(1.25);
    }
    to {
      opacity: 1;
      transform: translateY(-50%) scale(1);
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
  .strip { position: absolute; inset: 0; pointer-events: none; }
  .damage {
    position: absolute;
    left: 50px;
    top: 90px;
    margin: 0;
    z-index: 6;
    font-size: 42px;
    line-height: 1.1;
    color: var(--mr-hit);
    text-shadow: 0 2px 12px rgba(0, 0, 0, 0.9);
  }
  .summary {
    position: absolute;
    left: 50px;
    top: 142px;
    margin: 0;
    z-index: 6;
    font-size: 22px;
    line-height: 1.2;
    text-shadow: 0 2px 10px rgba(0, 0, 0, 0.9);
  }
  .summary[data-verdict="good"] { color: var(--mr-judge-perfect); }
  .summary[data-verdict="bad"] { color: var(--mr-judge-miss); }
  .callout {
    position: absolute;
    left: 50px;
    top: 180px;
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
  .morse-legend {
    position: absolute;
    right: 40px;
    top: 512px;
    margin: 0;
    z-index: 4;
    padding: 6px 14px;
    border-radius: 999px;
    background: rgba(0, 0, 0, 0.62);
    border: 1px solid rgba(255, 255, 255, 0.16);
    font-size: 16px;
    line-height: 1.2;
    letter-spacing: 0.04em;
    color: rgba(255, 255, 255, 0.8);
    pointer-events: none;
    white-space: nowrap;
  }
  .beam-layer { position: absolute; inset: 0; width: 1280px; height: 720px; z-index: 3; pointer-events: none; }
  .beam-layer line { stroke: var(--mr-ink); stroke-linecap: round; }
  .beam-layer .beam-glow { stroke: var(--mr-hit); opacity: 0.3; }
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
    padding: 12px 16px;
    background: var(--mr-enemy);
    color: var(--mr-ink);
    font-size: 24px;
    text-align: center;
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
  .error { position: absolute; inset: 0; display: grid; place-items: center; font-size: 32px; }
</style>
