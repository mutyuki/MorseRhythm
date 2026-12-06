<script lang="ts">
  import { STRIP_CENTER_Y, symbolScale, unitOffset } from "./metrics.js";

  let {
    units,
    notes,
    karaokeIndex = -1,
    revealUnits = null,
    playheadUnits = null,
    beatGrid = true,
  }: {
    units: number;
    notes: readonly { readonly durationUnits: number; readonly startUnits: number }[];
    karaokeIndex?: number;
    revealUnits?: number | null;
    playheadUnits?: number | null;
    beatGrid?: boolean;
  } = $props();

  const clipPrefix = $props.id();
  const k = $derived(symbolScale(units));
  const baselineY = $derived(STRIP_CENTER_Y + k / 2 + 12);
  const beatTicks = $derived.by(() => {
    if (!beatGrid || !(units > 0)) {
      return [];
    }
    const ticks: number[] = [];
    for (let u = 0; u <= units; u += 4) {
      ticks.push(u);
    }
    return ticks;
  });
  const showPlayhead = $derived(
    playheadUnits !== null && units > 0 && playheadUnits <= units + 2
  );
  const playheadX = $derived(
    playheadUnits === null
      ? unitOffset(units, 0)
      : unitOffset(units, Math.max(0, Math.min(units, playheadUnits)))
  );
  const noteItems = $derived(
    notes.map((note, index) => {
      const visibleUnits =
        revealUnits === null
          ? note.durationUnits
          : Math.min(
              note.durationUnits,
              Math.max(0, revealUnits - note.startUnits)
            );
      const isDash = note.durationUnits >= 3;
      const x = unitOffset(units, note.startUnits);
      let activeUnits = 0;
      if (playheadUnits === null) {
        activeUnits = index < karaokeIndex ? visibleUnits : 0;
      } else if (isDash) {
        activeUnits = Math.min(
          visibleUnits,
          Math.max(0, playheadUnits - note.startUnits)
        );
      } else if (playheadUnits >= note.startUnits) {
        activeUnits = visibleUnits;
      }
      const fullyActive = visibleUnits > 0 && activeUnits >= visibleUnits;
      const partiallyActive =
        isDash &&
        visibleUnits > 0 &&
        activeUnits > 0 &&
        activeUnits < visibleUnits;
      return {
        activeUnits,
        clipId: `${clipPrefix}-note-${index}`,
        durationUnits: note.durationUnits,
        fullyActive,
        isDash,
        partiallyActive,
        visibleUnits,
        x,
      };
    })
  );
</script>

<svg aria-label="モールス符号" class="strip" viewBox="0 0 1280 720">
  <defs>
    {#each noteItems as item}
      {#if item.partiallyActive}
        <clipPath id={item.clipId}>
          <rect
            height={k}
            width={item.activeUnits * k}
            x={item.x}
            y={STRIP_CENTER_Y - k / 2}
          />
        </clipPath>
      {/if}
    {/each}
  </defs>

  {#if beatGrid && units > 0}
    <g aria-hidden="true" class="beat-grid">
      <line
        class="beat-baseline"
        x1={unitOffset(units, 0)}
        x2={unitOffset(units, units)}
        y1={baselineY}
        y2={baselineY}
      />
      {#each beatTicks as tick}
        {@const tickX = unitOffset(units, tick)}
        <line
          class="beat-tick"
          x1={tickX}
          x2={tickX}
          y1={baselineY - 6}
          y2={baselineY + 6}
        />
      {/each}
    </g>
  {/if}

  {#if revealUnits !== null}
    <g aria-hidden="true">
      {#each noteItems as item}
        {#if item.isDash}
          <rect
            class="symbol ghost"
            height={k}
            rx={k / 2}
            width={item.durationUnits * k}
            x={item.x}
            y={STRIP_CENTER_Y - k / 2}
          />
        {:else}
          <circle
            class="symbol ghost"
            cx={item.x + k / 2}
            cy={STRIP_CENTER_Y}
            r={k / 2}
          />
        {/if}
      {/each}
    </g>
  {/if}

  {#each noteItems as item}
    {#if item.visibleUnits > 0}
      {#if item.isDash}
        {#if item.fullyActive}
          <rect
            class="symbol active"
            height={k}
            rx={k / 2}
            width={item.visibleUnits * k}
            x={item.x}
            y={STRIP_CENTER_Y - k / 2}
          />
        {:else}
          <rect
            class="symbol"
            height={k}
            rx={k / 2}
            width={item.visibleUnits * k}
            x={item.x}
            y={STRIP_CENTER_Y - k / 2}
          />
          {#if item.partiallyActive}
            <g class="active-glow">
              <rect
                class="symbol active-fill"
                clip-path={`url(#${item.clipId})`}
                height={k}
                rx={k / 2}
                width={item.visibleUnits * k}
                x={item.x}
                y={STRIP_CENTER_Y - k / 2}
              />
            </g>
          {/if}
        {/if}
      {:else}
        <circle
          class:active={item.fullyActive}
          class="symbol"
          cx={item.x + k / 2}
          cy={STRIP_CENTER_Y}
          r={k / 2}
        />
      {/if}
    {/if}
  {/each}

  {#if showPlayhead}
    <g aria-hidden="true" class="playhead-group">
      <line
        class="playhead-glow"
        x1={playheadX}
        x2={playheadX}
        y1={STRIP_CENTER_Y - k / 2 - 14}
        y2={baselineY + 8}
      />
      <line
        class="playhead"
        x1={playheadX}
        x2={playheadX}
        y1={STRIP_CENTER_Y - k / 2 - 14}
        y2={baselineY + 8}
      />
    </g>
  {/if}
</svg>

<style>
  .strip {
    width: 1280px;
    height: 720px;
    display: block;
  }
  .beat-baseline {
    stroke: var(--mr-line);
    stroke-width: 1.5;
    opacity: 0.2;
  }
  .beat-tick {
    stroke: var(--mr-line);
    stroke-width: 2;
    stroke-linecap: round;
    opacity: 0.35;
  }
  .symbol {
    fill: var(--mr-ink);
  }
  .symbol.ghost {
    opacity: 0.2;
  }
  .symbol.active {
    fill: var(--mr-hit);
    filter: drop-shadow(0 0 8px var(--mr-hit));
  }
  .active-glow {
    filter: drop-shadow(0 0 8px var(--mr-hit));
  }
  .symbol.active-fill {
    fill: var(--mr-hit);
  }
  .playhead-glow {
    stroke: var(--mr-hit);
    stroke-width: 8;
    stroke-linecap: round;
    opacity: 0.28;
  }
  .playhead {
    stroke: var(--mr-hit);
    stroke-width: 3;
    stroke-linecap: round;
    filter: drop-shadow(0 0 8px var(--mr-hit));
  }
</style>
