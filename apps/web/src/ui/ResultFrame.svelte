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
          <PlayerShape shape={player.avatarShape} />
          <p class="value">{player.totalScore}</p>
          <p class="label">{player.displayName ?? player.playerId}</p>
        </div>
      {/each}
      <p class="total">合計 {totalScore}</p>
    </div>
  {/if}
</div>

<style>
  .result { position: absolute; inset: 0; display: grid; place-items: center; }
  h1 { margin: 0; font-size: 140px; letter-spacing: 0.08em; }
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
    top: 360px;
    left: 50%;
    transform: translateX(-50%);
    display: flex;
    gap: 32px;
    align-items: flex-end;
  }
  .score { display: grid; place-items: center; gap: 4px; }
  .value { margin: 0; font-size: 64px; }
  .label { margin: 0; font-size: 16px; }
  .total { margin: 0 0 8px; font-size: 24px; }
</style>
