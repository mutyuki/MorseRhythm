<script lang="ts">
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

  const ratio = $derived(maxHp > 0 ? Math.min(1, Math.max(0, hp / maxHp)) : 0);
  const inner = $derived(145 + (1 - ratio) * 70);
</script>

<svg aria-hidden="true" class="enemy" viewBox="0 0 460 460">
  {#if shape === "square"}
    <polygon class="outline" points="230,4 456,230 230,456 4,230" />
  {:else if shape === "triangle"}
    <polygon class="outline" points="230,4 425.722741,343 34.277259,343" />
  {:else}
    <circle class="outline" cx="230" cy="230" r="226" />
  {/if}
  <circle class="void" cx="230" cy="230" r={shape === "triangle" ? inner * 0.72 : inner} />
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
