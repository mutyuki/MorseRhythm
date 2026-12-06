<script lang="ts">
  let {
    shape,
    coreShape = "circle",
    verdict = null,
  }: {
    shape: "square" | "triangle" | "circle";
    coreShape?: "square" | "triangle" | "circle" | undefined;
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
    <polygon points="30,3 53.382686,43.5 6.617314,43.5" />
  {:else}
    <circle cx="30" cy="30" r="27" />
  {/if}
  <g transform={shape === "triangle" ? "translate(30 30) scale(0.72)" : "translate(30 30)"}>
    {#if coreShape === "square"}
      <rect class="inner" x="-16" y="-16" width="32" height="32" />
      <rect class="core" x="-8" y="-8" width="16" height="16" />
    {:else if coreShape === "triangle"}
      <polygon class="inner" points="0,-16 13.856406,8 -13.856406,8" />
      <polygon class="core" points="0,-8 6.928203,4 -6.928203,4" />
    {:else}
      <circle class="inner" r="16" />
      <circle class="core" r="8" />
    {/if}
  </g>
</svg>

<style>
  .player { width: 100%; height: 100%; max-width: 60px; max-height: 60px; display: block; overflow: hidden; pointer-events: none; }
  .player > :first-child {
    fill: var(--player-color);
    stroke: var(--player-color);
    stroke-width: 1px;
  }
  .inner { fill: var(--mr-bg); }
  .core { fill: var(--mr-player); }
</style>
