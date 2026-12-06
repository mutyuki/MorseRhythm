<script lang="ts">
  import { enemyBand } from "./metrics.js";

  let {
    hp,
    maxHp,
    shape = "circle",
    coreRadius = 8,
    trackRadius = 20,
  }: {
    hp: number;
    maxHp: number;
    shape?: "square" | "triangle" | "circle";
    coreRadius?: number;
    trackRadius?: number;
  } = $props();

  const band = $derived(enemyBand(hp, maxHp));
  // 相似形の空洞を重心から広げ、どの辺もHP比に応じて削る。
  const inradius = $derived(shape === "triangle" ? 115 : shape === "square" ? 230 / Math.SQRT2 : 230);
  const innerScale = $derived(1 - band / inradius);
</script>

{#snippet silhouette(className: string)}
  {#if shape === "square"}
    <polygon class={className} points="230,0 460,230 230,460 0,230" />
  {:else if shape === "triangle"}
    <polygon class={className} points="230,0 429.185843,345 30.814157,345" />
  {:else}
    <circle class={className} cx="230" cy="230" r="230" />
  {/if}
{/snippet}

<svg aria-hidden="true" class="enemy" viewBox="0 0 460 460">
  {#if band > 0}
    {@render silhouette("outline")}
    <g transform={`translate(230 230) scale(${innerScale}) translate(-230 -230)`}>
      {@render silhouette("void")}
    </g>
  {/if}
  <circle class="track" cx="230" cy="230" r={trackRadius} />
  <circle class="dot" cx="230" cy="230" r={coreRadius} />
</svg>

<style>
  .enemy { width: 460px; height: 460px; display: block; }
  .outline { fill: var(--mr-enemy); }
  .void { fill: var(--mr-bg); stroke: none; }
  .track { fill: var(--mr-enemy); }
  .dot { fill: var(--mr-ink); }
</style>
