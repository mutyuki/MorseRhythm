<script lang="ts">
  import { RESULT_TIMINGS } from "./judge.js";
  import PlayerShape from "./PlayerShape.svelte";
  import type { SeatPlayer } from "./seat-states.js";

  let {
    outcome,
    totalScore,
    players = [],
    stepMs = RESULT_TIMINGS.startMs,
  }: {
    outcome: "CLEAR" | "FAILED" | "ENDED" | "DISCONNECTED";
    totalScore: number;
    players?: readonly (SeatPlayer & { readonly totalScore: number })[];
    stepMs?: number;
  } = $props();

  const showBurst = $derived(stepMs >= RESULT_TIMINGS.coreBurstMs);
  const showTitle = $derived(stepMs >= RESULT_TIMINGS.clearMs);
  const showScore = $derived(stepMs >= RESULT_TIMINGS.scoreMs);
</script>

<div class="result">
  <div class="burst" aria-hidden="true">
    {#each Array.from({ length: 24 }, (_, index) => index) as index}
      <span class:visible={showBurst} style={`--angle:${index * 15}deg`}></span>
    {/each}
  </div>
  {#if showTitle}<h1>{outcome}</h1>{/if}
  {#if showScore}
    <div class="scores">
      {#each players as player (player.playerId)}
        <div class="score">
          <div class="avatar"><PlayerShape shape={player.avatarShape} coreShape={player.avatarCoreShape} /></div>
          <p class="value">{player.totalScore}</p>
          <p class="label">{player.displayName ?? player.playerId}</p>
        </div>
      {/each}
      <p class="total">合計 {totalScore}</p>
    </div>
  {/if}
</div>

<style>
  .result { position: absolute; inset: 0; z-index: 10; background: var(--mr-bg); pointer-events: none; }
  h1 { position: absolute; top: 70px; left: 0; right: 0; text-align: center; margin: 0; font-size: 110px; line-height: 1.2; letter-spacing: 0.08em; }
  .burst { position: absolute; inset: 0; display: grid; place-items: center; }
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
  .scores {
    position: absolute;
    top: 240px;
    left: 80px;
    right: 80px;
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 20px;
  }
  .score { display: grid; grid-template-columns: 60px 1fr; align-items: center; gap: 0 12px; min-width: 0; }
  .avatar { width: 60px; height: 60px; grid-row: span 2; }
  .value { margin: 0; font-size: 42px; }
  .label { margin: 0; font-size: 16px; }
  .total { grid-column: 1 / -1; margin: 12px 0 0; font-size: 28px; text-align: center; }
</style>
