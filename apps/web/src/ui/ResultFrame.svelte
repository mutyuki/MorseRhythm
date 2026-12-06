<script lang="ts">
  import { onMount } from "svelte";
  import { RESULT_TIMINGS } from "./judge.js";
  import PlayerShape from "./PlayerShape.svelte";
  import { displayNameOf, type SeatPlayer } from "./seat-states.js";

  type Outcome = "CLEAR" | "FAILED" | "ENDED" | "DISCONNECTED";

  const OUTCOME_SUBTITLES: Record<Outcome, string> = {
    CLEAR: "ボス撃破！",
    FAILED: "20問終了・あと少し！",
    ENDED: "全員が切断されました",
    DISCONNECTED: "ホストの接続が切れました",
  };

  let {
    outcome,
    totalScore,
    players = [],
    stepMs,
  }: {
    outcome: Outcome;
    totalScore: number;
    players?: readonly (SeatPlayer & { readonly totalScore: number })[];
    stepMs?: number;
  } = $props();

  let animatedStepMs = $state(0);

  onMount(() => {
    if (stepMs !== undefined) {
      return;
    }
    const milestones = [
      RESULT_TIMINGS.coreBurstMs,
      RESULT_TIMINGS.clearMs,
      RESULT_TIMINGS.scoreMs,
      RESULT_TIMINGS.startMs,
    ];
    const timers = milestones.map((ms) =>
      setTimeout(() => {
        animatedStepMs = Math.max(animatedStepMs, ms);
      }, ms)
    );
    return () => {
      for (const timer of timers) {
        clearTimeout(timer);
      }
    };
  });

  const activeStepMs = $derived(stepMs ?? animatedStepMs);
  const showBurst = $derived(
    outcome === "CLEAR" && activeStepMs >= RESULT_TIMINGS.coreBurstMs
  );
  const showTitle = $derived(activeStepMs >= RESULT_TIMINGS.clearMs);
  const showScore = $derived(activeStepMs >= RESULT_TIMINGS.scoreMs);
  const subtitle = $derived(OUTCOME_SUBTITLES[outcome]);

  const rankedPlayers = $derived(
    [...players].sort((a, b) => b.totalScore - a.totalScore)
  );
  const topScore = $derived(rankedPlayers[0]?.totalScore ?? 0);
  const gridColumns = $derived(Math.max(1, Math.min(rankedPlayers.length, 4)));
</script>

<div class="result" data-outcome={outcome}>
  {#if outcome === "CLEAR"}
    <div class="burst" aria-hidden="true">
      {#each Array.from({ length: 24 }, (_, index) => index) as index}
        <span class:visible={showBurst} style={`--angle:${index * 15}deg`}></span>
      {/each}
    </div>
  {/if}

  {#if showTitle}
    <header class="heading">
      <h1 class:compact={outcome === "DISCONNECTED"}>{outcome}</h1>
      <p class="subtitle">{subtitle}</p>
    </header>
  {/if}

  {#if showScore}
    <div class="board">
      {#if rankedPlayers.length > 0}
        <div class="scores" style={`--cols:${gridColumns}`}>
          {#each rankedPlayers as player (player.playerId)}
            {@const isMvp = player.totalScore > 0 && player.totalScore === topScore}
            <div class="score" class:mvp={isMvp}>
              {#if isMvp}
                <span class="badge">1ST</span>
              {/if}
              <div class="avatar">
                <PlayerShape shape={player.avatarShape} coreShape={player.avatarCoreShape} />
              </div>
              <div class="details">
                <p class="value">{player.totalScore}</p>
                <p class="label">{displayNameOf(player, players)}</p>
              </div>
            </div>
          {/each}
        </div>
      {/if}
      <p class="total">合計 {totalScore}</p>
    </div>
  {/if}
</div>

<style>
  .result {
    position: absolute;
    inset: 0;
    z-index: 10;
    background: var(--mr-bg);
    pointer-events: none;
    overflow: hidden;
  }
  .heading {
    position: absolute;
    top: 44px;
    left: 40px;
    right: 40px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    animation: reveal-up 280ms ease-out both;
  }
  h1 {
    margin: 0;
    text-align: center;
    font-size: 104px;
    line-height: 1.08;
    letter-spacing: 0.08em;
    color: var(--mr-ink);
  }
  .result[data-outcome="CLEAR"] h1 {
    color: var(--mr-hit);
    text-shadow: 0 0 28px color-mix(in srgb, var(--mr-hit) 45%, transparent);
  }
  .result[data-outcome="DISCONNECTED"] h1,
  .result[data-outcome="ENDED"] h1 {
    color: var(--mr-enemy);
  }
  h1.compact {
    font-size: 84px;
    letter-spacing: 0.05em;
  }
  .subtitle {
    margin: 0;
    font-size: 26px;
    line-height: 1.2;
    letter-spacing: 0.04em;
    color: var(--mr-wait);
    text-align: center;
  }
  .result[data-outcome="CLEAR"] .subtitle {
    color: var(--mr-ink);
  }
  .burst {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
  }
  .burst span {
    position: absolute;
    width: 8px;
    height: 8px;
    background: var(--mr-hit);
    opacity: 0;
    transform: rotate(var(--angle)) translateY(0);
  }
  .burst span.visible {
    animation: burst 500ms ease-out forwards;
  }
  @keyframes burst {
    from { opacity: 1; transform: rotate(var(--angle)) translateY(0); }
    to { opacity: 0; transform: rotate(var(--angle)) translateY(260px); }
  }
  @keyframes reveal-up {
    from { opacity: 0; transform: translateY(14px); }
    to { opacity: 1; transform: translateY(0); }
  }
  .board {
    position: absolute;
    top: 216px;
    left: 60px;
    right: 60px;
    bottom: 126px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 20px;
    animation: reveal-up 320ms ease-out both;
  }
  .scores {
    width: 100%;
    display: grid;
    grid-template-columns: repeat(var(--cols, 1), minmax(0, 260px));
    justify-content: center;
    gap: 18px 20px;
  }
  .score {
    position: relative;
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
    padding: 14px 16px;
    box-sizing: border-box;
    border: 2px solid color-mix(in srgb, var(--mr-line) 45%, transparent);
    border-radius: 16px;
    background: color-mix(in srgb, var(--mr-ink) 5%, transparent);
  }
  .score.mvp {
    border-color: var(--mr-hit);
    background: color-mix(in srgb, var(--mr-hit) 10%, transparent);
    box-shadow: 0 0 18px color-mix(in srgb, var(--mr-hit) 28%, transparent);
  }
  .badge {
    position: absolute;
    top: -11px;
    right: 12px;
    padding: 2px 10px;
    border-radius: 999px;
    background: var(--mr-hit);
    color: var(--mr-bg);
    font-size: 13px;
    line-height: 1.3;
    letter-spacing: 0.08em;
  }
  .avatar {
    width: 56px;
    height: 56px;
    flex: none;
  }
  .details {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    flex: 1;
  }
  .value {
    margin: 0;
    font-size: 40px;
    line-height: 1.05;
    font-variant-numeric: tabular-nums;
  }
  .score.mvp .value {
    color: var(--mr-hit);
  }
  .label {
    margin: 0;
    font-size: 16px;
    line-height: 1.25;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .total {
    margin: 0;
    font-size: 30px;
    line-height: 1.2;
    letter-spacing: 0.04em;
    font-variant-numeric: tabular-nums;
    text-align: center;
  }
  @media (prefers-reduced-motion: reduce) {
    .heading,
    .board {
      animation: none;
    }
  }
</style>
