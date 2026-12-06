<script lang="ts">
  import { STRIP_CENTER_Y, symbolScale, unitOffset } from "./metrics.js";

  let {
    units,
    notes,
    karaokeIndex = -1,
    revealUnits = null,
  }: {
    units: number;
    notes: readonly { readonly durationUnits: number; readonly startUnits: number }[];
    karaokeIndex?: number;
    revealUnits?: number | null;
  } = $props();

  const k = $derived(symbolScale(units));
</script>

<svg aria-label="モールス符号" class="strip" viewBox="0 0 1280 720">
  {#each notes as note, index}
    {@const visibleUnits = revealUnits === null ? note.durationUnits : Math.min(note.durationUnits, Math.max(0, revealUnits - note.startUnits))}
    {#if visibleUnits > 0}
    {#if note.durationUnits >= 3}
      <rect
        class:active={index < karaokeIndex}
        class="symbol"
        height={k}
        rx={k / 2}
        width={visibleUnits * k}
        x={unitOffset(units, note.startUnits)}
        y={STRIP_CENTER_Y - k / 2}
      />
    {:else}
      <circle
        class:active={index < karaokeIndex}
        class="symbol"
        cx={unitOffset(units, note.startUnits) + k / 2}
        cy={STRIP_CENTER_Y}
        r={k / 2}
      />
    {/if}
    {/if}
  {/each}
</svg>

<style>
  .strip { width: 1280px; height: 720px; display: block; }
  .symbol { fill: var(--mr-ink); }
  .symbol.active { fill: var(--mr-hit); }
</style>
