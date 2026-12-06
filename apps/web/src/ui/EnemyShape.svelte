<script lang="ts">
  import { enemyBand } from "./metrics.js";

  let {
    hp,
    maxHp,
    shape = "circle",
    coreRadius = 8,
    trackRadius = 20,
    enraged = false,
    sounding = false,
  }: {
    hp: number;
    maxHp: number;
    shape?: "square" | "triangle" | "circle";
    coreRadius?: number;
    trackRadius?: number;
    enraged?: boolean;
    sounding?: boolean;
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

<svg aria-hidden="true" class={['enemy', { enraged }]} viewBox="0 0 460 460">
  {#if band > 0}
    {#if enraged}
      <circle class="enrage-aura" cx="230" cy="230" r="228" />
    {/if}
    {@render silhouette("outline")}
    <g transform={`translate(230 230) scale(${innerScale}) translate(-230 -230)`}>
      {@render silhouette("void")}
    </g>
  {/if}
  <circle class="track" cx="230" cy="230" r={trackRadius} />
  {#if sounding}
    <circle class="dot-halo" cx="230" cy="230" r={coreRadius + 10} />
  {/if}
  <circle class="dot" cx="230" cy="230" r={coreRadius} />
</svg>

<style>
  .enemy {
    width: 460px;
    height: 460px;
    display: block;
    overflow: visible;
  }
  .enemy.enraged .outline {
    animation: boss-enrage-glow 720ms ease-in-out infinite alternate;
  }
  .enrage-aura {
    fill: none;
    stroke: var(--mr-judge-miss);
    stroke-width: 10;
    opacity: 0.7;
    transform-origin: 230px 230px;
    animation: boss-enrage-ring 840ms ease-out infinite;
  }
  .outline { fill: var(--mr-enemy); }
  .void { fill: var(--mr-bg); stroke: none; }
  .track { fill: var(--mr-enemy); }
  .dot-halo {
    fill: color-mix(in srgb, var(--mr-hit) 36%, transparent);
    stroke: var(--mr-hit);
    stroke-width: 3;
    filter: drop-shadow(0 0 12px var(--mr-hit));
  }
  .dot { fill: var(--mr-ink); }
  @keyframes boss-enrage-glow {
    from {
      filter: drop-shadow(0 0 18px var(--mr-judge-miss));
    }
    to {
      filter: drop-shadow(0 0 34px var(--mr-hit));
    }
  }
  @keyframes boss-enrage-ring {
    0% {
      transform: scale(0.98);
      opacity: 0.8;
      stroke: var(--mr-judge-miss);
    }
    60% {
      stroke: var(--mr-hit);
    }
    100% {
      transform: scale(1.08);
      opacity: 0;
      stroke: var(--mr-judge-miss);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .enemy.enraged .outline {
      animation: none;
      filter: drop-shadow(0 0 22px var(--mr-judge-miss));
    }
    .enrage-aura {
      animation: none;
      opacity: 0.55;
      transform: scale(1.03);
    }
  }
</style>
