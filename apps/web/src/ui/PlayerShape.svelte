<script lang="ts">
  let {
    shape,
    verdict = null,
  }: {
    shape: "square" | "triangle" | "circle";
    verdict?: "perfect" | "close" | "miss" | null;
  } = $props();

  const color = $derived(verdict ? `var(--mr-judge-${verdict})` : "var(--mr-player)");
</script>

<svg
  aria-hidden="true"
  class="player"
  style={`--player-color:${color}`}
  viewBox="0 0 60 60"
>
  {#if shape === "square"}
    <rect height="52" width="52" x="4" y="4" />
  {:else if shape === "triangle"}
    <polygon points="30,3 57,55 3,55" />
  {:else}
    <circle cx="30" cy="30" r="27" />
  {/if}
  <circle class="inner" cx="30" cy="30" r="19" />
  <circle class="core" cx="30" cy="30" r="9" />
</svg>

<style>
  .player { width: 60px; height: 60px; display: block; overflow: visible; }
  .player > :first-child {
    fill: none;
    stroke: var(--player-color);
    stroke-width: 3px;
    filter: drop-shadow(0 0 6px var(--player-color));
  }
  .inner { fill: none; stroke: var(--mr-player); stroke-width: 2px; }
  .core { fill: var(--mr-player); }
</style>
