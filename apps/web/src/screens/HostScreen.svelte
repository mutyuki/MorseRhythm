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
  import JudgeOutline from "../ui/JudgeOutline.svelte";
  import MorseSymbolStrip from "../ui/MorseSymbolStrip.svelte";
  import ResultFrame from "../ui/ResultFrame.svelte";
  import SeatGrid from "../ui/SeatGrid.svelte";
  import Stage from "../ui/Stage.svelte";
  import { damageText, resultLabel, sceneOf, startReasonText } from "./host-view.js";

  let view = $state<GameView | null>(null);
  let error = $state<string | null>(null);
  let controller = $state<Awaited<
    ReturnType<typeof connectRealClient>
  >["controller"] | null>(null);
  let stop: (() => void) | null = null;
  let stopEffects: (() => void) | null = null;
  let now = $state(performance.now());
  let verdicts = $state<Record<string, "perfect" | "close" | "miss">>({});
  let judgeId = $state(0);
  let lastJudge = $state<{ id: number; playerId: string } | null>(null);
  let busy = $state(false);
  let fault = $state<string | null>(null);
  let disconnected = $state(false);
  let damage = $state<number | null>(null);
  let denominator = $state<number | null>(null);
  let counts = $state<JudgementCounts | null>(null);
  let hpb = $state<number | null>(null);

  let beams = $state<string[]>([]);

  const scene = $derived(sceneOf(view?.phase ?? "lobby"));
  const players = $derived<GameView["players"]>(view ? view.players : []);
  const example = $derived(view?.round?.example ?? null);
  const inputWindow = $derived(view?.round?.inputWindow ?? null);
  const unitMs = $derived(60_000 / (view?.round?.bpm ?? 120) / 4);
  const startReason = $derived(
    startReasonText(view?.availabilityReasons?.startBattle, players.length)
  );

  const elapsed = $derived(now);

  function notesStarted(notes: readonly { startUnits: number }[], fromMs: number) {
    const current = performance.timeOrigin + elapsed;
    return notes.filter((note) => fromMs + note.startUnits * unitMs <= current)
      .length;
  }

  const exampleStarted = $derived.by(() => {
    if (!example || !view) {
      return 0;
    }
    return notesStarted(example.notes, view.timing.phaseStartsAtServerMonoMs + 4 * unitMs);
  });
  const activeNotes = $derived.by(() => {
    if (!example || !inputWindow) {
      return 0;
    }
    void view?.revision;
    return notesStarted(example.notes, inputWindow.startsAtServerMonoMs);
  });

  onMount(() => {
    let disposed = false;
    const timer = setInterval(() => {
      now = performance.now();
    }, 80);
    void (async () => {
      try {
        const bundle = await connectRealClient({
          origin: window.location.origin,
          role: "host",
        });
        if (disposed) {
          bundle.controller.dispose();
          return;
        }
        controller = bundle.controller;
        stop = bundle.controller.subscribe(() => {
          view = bundle.view();
        });
        stopEffects = bundle.subscribeEffects((event: PresentationEvent) => {
          handleEffect(event);
        });
        view = bundle.view();
      } catch {
        error = "サーバーへ接続できません";
      }
    })();
    return () => {
      disposed = true;
      clearInterval(timer);
      stop?.();
      stopEffects?.();
      controller?.dispose();
    };
  });

  function handleEffect(event: PresentationEvent) {
    if (event.type === "note_judged") {
      const judged = event as NoteJudgedEvent;
      judgeId += 1;
      verdicts = { ...verdicts, [judged.playerId]: judged.verdict };
      lastJudge = { id: judgeId, playerId: judged.playerId };
      return;
    }
    if (event.type === "round_resolved") {
      damage = event.result.damage;
      denominator = event.result.denominator ?? event.result.scores.length;
      hpb = event.result.hpBefore;
      beams = [
        ...(event.result.includedPlayerIds ??
          event.result.scores.map((score) => score.playerId)),
      ];
      const first = event.result.scores[0];
      counts = first?.counts ?? null;
      setTimeout(() => {
        beams = [];
        damage = null;
        denominator = null;
        counts = null;
      }, 1800);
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
    if (!controller || busy) {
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
      }
      await controller.start();
    } finally {
      busy = false;
    }
  }

  const enemyX = $derived(
    scene === "entry" ? 420 : scene === "count_in" ? 420 : 1010
  );
  const lastVerdict = $derived(
    lastJudge ? (verdicts[lastJudge.playerId] ?? null) : null
  );
</script>

<Stage>
  {#if error}
    <p class="error">{error}</p>
  {/if}

  {#if !error && (!view || scene === "lobby")}
    <section class="lobby">
      <div class="seats">
        <SeatGrid {players} {verdicts} />
      </div>
      <div class="start">
        <AvailabilityAction
          enabled={view?.availability.startBattle ?? false}
          label="開始"
          onaction={start}
          pending={busy}
          reason={startReason}
        />
      </div>
    </section>
  {:else if view}
    <section class="battle">
      <div
        class="enemy-wrap"
        class:example={scene === "example"}
        class:perform={scene === "perform" || scene === "collect" || scene === "attack"}
        style={`left:${enemyX}px`}
      >
        <EnemyShape
          elapsedNotes={scene === "example" ? exampleStarted : 0}
          hp={hpb ?? view.boss.hp}
          maxHp={view.boss.maxHp}
          shape="circle"
          totalNotes={example?.notes.length ?? 0}
        />
      </div>

      {#if example && (scene === "example" || scene === "perform" || scene === "collect")}
        <p class="reading" class:active={scene !== "example"}>
          {example.reading}
        </p>
        <div class="strip">
          <MorseSymbolStrip
            karaokeIndex={scene === "perform" || scene === "collect" ? activeNotes : -1}
            notes={example.notes}
            units={example.frameUnits}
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

      {#each beams as playerId, index (playerId)}
        {@const playerIndex = players.findIndex((player) => player.playerId === playerId)}
        <div
          class="beam"
          style={`left:${120 + (playerIndex % 4) * 300}px; bottom:170px; animation-delay:${index * 80}ms`}
        ></div>
      {/each}

      {#if scene !== "ended"}
      <div class="seats bottom">
        <SeatGrid {players} {verdicts} />
        {#if lastJudge}
          <div class="judge" style={`left:${players.findIndex((player) => player.playerId === lastJudge?.playerId) % 4 * 300 + 30}px`}>
            <JudgeOutline eventId={lastJudge.id} verdict={lastVerdict} />
          </div>
        {/if}
      </div>
      {/if}

      {#if scene === "attack"}
        <div class="attack">攻撃</div>
      {/if}
    </section>

    {#if scene === "ended"}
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
          enabled={view.availability.startBattle}
          label="開始"
          onaction={start}
          pending={busy}
          reason={startReason}
        />
      </div>
    {/if}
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
    transition: left 2000ms ease-out;
  }
  .reading {
    position: absolute;
    left: 50px;
    top: 386px;
    margin: 0;
    font-size: 64px;
    line-height: 1;
    -webkit-text-stroke: 2px var(--mr-ink);
    color: transparent;
  }
  .reading.active { color: var(--mr-hit); -webkit-text-stroke: 0; }
  .strip { position: absolute; inset: 0; }
  .damage {
    position: absolute;
    left: 50px;
    top: 400px;
    margin: 0;
    font-size: 28px;
    color: var(--mr-hit);
  }
  .summary {
    position: absolute;
    left: 50px;
    top: 360px;
    margin: 0;
    font-size: 24px;
  }
  .summary[data-verdict="good"] { color: var(--mr-judge-perfect); }
  .summary[data-verdict="bad"] { color: var(--mr-judge-miss); }
  .beam {
    position: absolute;
    width: 4px;
    height: 300px;
    background: var(--mr-ink);
    transform-origin: bottom;
    animation: beam 120ms ease-out forwards;
    pointer-events: none;
  }
  @keyframes beam {
    from { opacity: 1; }
    to { opacity: 0; }
  }
  .judge { position: absolute; bottom: 40px; width: 60px; height: 60px; }
  .attack {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    font-size: 96px;
    color: var(--mr-hit);
  }
  .restart {
    position: absolute;
    left: 50%;
    bottom: 24px;
    transform: translateX(-50%);
  }
  .fault {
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
