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
  import { damageText, resultLabel, timedSceneOf, startReasonText, verdictSummary } from "./host-view.js";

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

  const scene = $derived(timedSceneOf(view, performance.timeOrigin + now + clockOffsetMs));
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
  const trailUnits = $derived(Math.max(0, (performance.timeOrigin + now + clockOffsetMs - exampleStartMs) / unitMs));
  const patternUnits = $derived(example?.notes.reduce((end, note) => Math.max(end, note.startUnits + note.durationUnits), 0) ?? 0);
  const returnDurationMs = $derived(returnBeatMs * ENEMY_RETURN_BEATS);
  const laserDurationMs = $derived(returnBeatMs * LASER_BEATS);
  const returnElapsedMs = $derived(returnAtMs === null ? returnDurationMs : Math.max(0, now - returnAtMs));
  const returning = $derived(returnAtMs !== null && returnElapsedMs < returnDurationMs);
  const visibleEnemyHp = $derived(returning && hpb !== null ? hpb + (returnHpAfter - hpb) * Math.min(1, returnElapsedMs / 500) : view?.boss.hp ?? 1000);

  const elapsed = $derived(now);

  function notesStarted(notes: readonly { startUnits: number }[], fromMs: number) {
    const current = performance.timeOrigin + elapsed + clockOffsetMs;
    return notes.filter((note) => fromMs + note.startUnits * unitMs <= current)
      .length;
  }

  const coreRadius = $derived(
    scene === "example" && example
      ? exampleRadius(example.notes, (performance.timeOrigin + now + clockOffsetMs - exampleStartMs) / unitMs, patternUnits)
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
    let disposed = false;
    let serverClock: (() => number) | null = null;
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
          view = connected.view();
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
      disposed = true;
      clearInterval(timer);
      if (returnTimer) clearTimeout(returnTimer);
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
      const first = event.result.scores[0];
      counts = first?.counts ?? null;
      if (returnTimer) clearTimeout(returnTimer);
      returnTimer = setTimeout(() => {
        beams = [];
        damage = null;
        denominator = null;
        counts = null;
        hpb = null;
        returnAtMs = null;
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
        feedback = {};
        fault = null;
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
      <div class="seats">
        <SeatGrid players={connectedPlayers} {verdicts} />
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
      <div
        class={['enemy-wrap', { example: scene === "example", perform: scene === "perform" || scene === "collect" || scene === "attack" }]}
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

      {#if example && !returning && (scene === "example" || scene === "perform" || scene === "collect")}
        <p class={['reading', { active: scene !== "example" }]}>
          {example.reading}
        </p>
        <div class="strip">
          <MorseSymbolStrip
            karaokeIndex={scene === "perform" || scene === "collect" ? activeNotes : -1}
            notes={example.notes}
            revealUnits={scene === "example" ? trailUnits : null}
            units={patternUnits}
          />
        </div>
      {/if}

      {#if damage !== null}
        <p class="damage">{damageText(damage, denominator)}</p>
      {/if}
      {#if counts}
        <p class="summary" data-verdict={counts.miss + counts.extra === 0 ? "good" : "bad"}>
          {counts.perfect}ぴったり / {counts.close}おしい / {counts.miss}ミス
        </p>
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
      <div class="seats bottom">
        <SeatGrid {players} {verdicts} />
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
          onaction={() => { returnedToLobby = true; }}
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
  .seats { position: absolute; left: 40px; top: 80px; width: 1200px; }
  .seats.bottom { top: 560px; }
  .start { position: absolute; left: 50%; bottom: 40px; transform: translateX(-50%); }
  .enemy-wrap {
    position: absolute;
    top: 20px;
    width: 460px;
    height: 460px;
    transform: translateX(-50%);
    z-index: 2;
  }
  .reading {
    position: absolute;
    left: 50px;
    top: 486px;
    margin: 0;
    font-size: 48px;
    line-height: 1;
    -webkit-text-stroke: 2px var(--mr-ink);
    color: transparent;
  }
  .reading.active { color: var(--mr-hit); -webkit-text-stroke: 0; }
  .strip { position: absolute; inset: 0; pointer-events: none; }
  .damage {
    position: absolute;
    left: 50px;
    top: 486px;
    margin: 0;
    font-size: 28px;
    color: var(--mr-hit);
  }
  .summary {
    position: absolute;
    left: 50px;
    top: 522px;
    margin: 0;
    font-size: 20px;
  }
  .summary[data-verdict="good"] { color: var(--mr-judge-perfect); }
  .summary[data-verdict="bad"] { color: var(--mr-judge-miss); }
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
