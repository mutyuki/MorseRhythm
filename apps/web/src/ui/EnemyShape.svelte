<script lang="ts">
  import { exampleRadius, enemyBand, enemyInnerRadius } from "./metrics.js";

  let {
    hp,
    maxHp,
    shape = "circle",
    elapsedNotes = 0,
    totalNotes = 0,
  }: {
    hp: number;
    maxHp: number;
    shape?: "square" | "triangle" | "circle";
    elapsedNotes?: number;
    totalNotes?: number;
  } = $props();

  const band = $derived(enemyBand(hp, maxHp));
  const inner = $derived(enemyInnerRadius(hp, maxHp));
  const dot = $derived(exampleRadius(elapsedNotes, totalNotes));
</script>

<svg aria-hidden="true" class="enemy" viewBox="0 0 460 460">
  {#if shape === "square"}
    <rect class="outline" height="396" width="396" x="32" y="32" />
    <rect class="void" height={inner * 2} width={inner * 2} x={230 - inner} y={230 - inner} />
  {:else if shape === "triangle"}
    <polygon class="outline" points="230,26 434,392 26,392" />
    <polygon class="void" points={`230,${230 - inner} ${230 + inner},${230 + inner * 0.85} ${230 - inner},${230 + inner * 0.85}`} />
  {:else}
    <circle class="outline" cx="230" cy="230" r="198" />
    <circle class="void" cx="230" cy="230" r={inner} />
  {/if}
  <circle class="track" cx="230" cy="230" r="105" />
  <circle class="ring" cx="230" cy="230" r="78" />
  <circle class="dot" cx="230" cy="230" r={dot} />
  <circle class="hp" cx="230" cy="230" r="198" stroke-width={band} />
</svg>

<style>
  .enemy { width: 460px; height: 460px; display: block; }
  .outline, .void, .track, .ring, .hp { fill: none; stroke: var(--mr-enemy); }
  .outline, .void { stroke: var(--mr-enemy); }
  .void { fill: var(--mr-bg); stroke: none; }
  .track { stroke: var(--mr-enemy); opacity: 0.6; }
  .ring { stroke: var(--mr-ink); stroke-width: 2px; }
  .dot { fill: var(--mr-ink); }
  .hp { stroke: var(--mr-enemy); }
</style>
