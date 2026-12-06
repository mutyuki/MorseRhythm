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

  const LANE_PAD_X = 20;
  const BEACON_SIZE = 9;
  const clipPrefix = $props.id();
  const k = $derived(symbolScale(units));
  const haloPad = $derived(Math.max(4, Math.min(7, k * 0.2)));
  const baselineY = $derived(STRIP_CENTER_Y + k / 2 + 16);
  const stripStartX = $derived(unitOffset(units, 0));
  const stripEndX = $derived(unitOffset(units, units));
  const laneTop = $derived(STRIP_CENTER_Y - k / 2 - 22);
  const laneBottom = $derived(baselineY + 14);
  const laneHeight = $derived(laneBottom - laneTop);
  const guideTop = $derived(laneTop + 6);
  const playheadTop = $derived(laneTop + 2);
  const playheadBottom = $derived(laneBottom - 2);
  const beatTicks = $derived.by(() => {
    if (!beatGrid || !(units > 0)) {
      return [];
    }
    const ticks: { isBar: boolean; unit: number; x: number }[] = [];
    for (let u = 0; u <= units; u += 4) {
      ticks.push({
        isBar: u % 16 === 0,
        unit: u,
        x: unitOffset(units, u),
      });
    }
    return ticks;
  });
  const showPlayhead = $derived(
    playheadUnits !== null && units > 0 && playheadUnits <= units + 2
  );
  const playheadX = $derived(
    playheadUnits === null
      ? stripStartX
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
      const isCurrent =
        playheadUnits !== null &&
        playheadUnits >= note.startUnits &&
        playheadUnits < note.startUnits + note.durationUnits;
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
        isCurrent,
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

  {#if units > 0}
    <rect
      aria-hidden="true"
      class="lane-backdrop"
      height={laneHeight}
      rx="14"
      width={stripEndX - stripStartX + LANE_PAD_X * 2}
      x={stripStartX - LANE_PAD_X}
      y={laneTop}
    />
  {/if}

  {#if beatGrid && units > 0}
    <g aria-hidden="true" class="beat-grid">
      {#each beatTicks as tick (tick.unit)}
        <line
          class={tick.isBar ? "bar-guide" : "beat-guide"}
          x1={tick.x}
          x2={tick.x}
          y1={guideTop}
          y2={baselineY}
        />
      {/each}
      <line
        class="beat-baseline"
        x1={stripStartX}
        x2={stripEndX}
        y1={baselineY}
        y2={baselineY}
      />
      {#each beatTicks as tick (tick.unit)}
        <line
          class="beat-tick"
          class:bar-tick={tick.isBar}
          x1={tick.x}
          x2={tick.x}
          y1={baselineY - 9}
          y2={baselineY + 9}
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

  <g aria-hidden="true" class="current-spotlight">
    {#each noteItems as item}
      {#if item.isCurrent && item.visibleUnits > 0}
        {#if item.isDash}
          <rect
            class="current-halo-aura"
            height={k + haloPad * 2}
            rx={(k + haloPad * 2) / 2}
            width={item.visibleUnits * k + haloPad * 2}
            x={item.x - haloPad}
            y={STRIP_CENTER_Y - k / 2 - haloPad}
          />
          <rect
            class="current-halo"
            height={k + haloPad * 2}
            rx={(k + haloPad * 2) / 2}
            width={item.visibleUnits * k + haloPad * 2}
            x={item.x - haloPad}
            y={STRIP_CENTER_Y - k / 2 - haloPad}
          />
        {:else}
          <circle
            class="current-halo-aura"
            cx={item.x + k / 2}
            cy={STRIP_CENTER_Y}
            r={k / 2 + haloPad}
          />
          <circle
            class="current-halo"
            cx={item.x + k / 2}
            cy={STRIP_CENTER_Y}
            r={k / 2 + haloPad}
          />
        {/if}
      {/if}
    {/each}
  </g>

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
        y1={playheadTop}
        y2={playheadBottom}
      />
      <line
        class="playhead"
        x1={playheadX}
        x2={playheadX}
        y1={playheadTop}
        y2={playheadBottom}
      />
      <rect
        class="playhead-beacon"
        height={BEACON_SIZE}
        rx="1.5"
        transform={`rotate(45 ${playheadX} ${playheadTop})`}
        width={BEACON_SIZE}
        x={playheadX - BEACON_SIZE / 2}
        y={playheadTop - BEACON_SIZE / 2}
      />
      <rect
        class="playhead-beacon"
        height={BEACON_SIZE}
        rx="1.5"
        transform={`rotate(45 ${playheadX} ${playheadBottom})`}
        width={BEACON_SIZE}
        x={playheadX - BEACON_SIZE / 2}
        y={playheadBottom - BEACON_SIZE / 2}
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
  .lane-backdrop {
    fill: color-mix(in srgb, var(--mr-ink) 7%, var(--mr-bg));
    fill-opacity: 0.9;
    stroke: color-mix(in srgb, var(--mr-line) 32%, transparent);
    stroke-width: 1.5;
  }
  .beat-guide {
    stroke: var(--mr-line);
    stroke-width: 1;
    opacity: 0.16;
  }
  .bar-guide {
    stroke: var(--mr-line);
    stroke-width: 1.75;
    opacity: 0.36;
  }
  .beat-baseline {
    stroke: var(--mr-line);
    stroke-width: 2;
    opacity: 0.42;
  }
  .beat-tick {
    stroke: var(--mr-line);
    stroke-width: 2;
    stroke-linecap: round;
    opacity: 0.5;
  }
  .beat-tick.bar-tick {
    stroke-width: 2.5;
    opacity: 0.72;
  }
  .symbol {
    fill: var(--mr-ink);
  }
  .symbol.ghost {
    fill-opacity: 0.28;
    stroke: var(--mr-ink);
    stroke-opacity: 0.32;
    stroke-width: 1.5;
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
  .current-halo-aura {
    fill: color-mix(in srgb, var(--mr-hit) 22%, transparent);
    animation: current-halo-pulse 640ms ease-in-out infinite alternate;
  }
  .current-halo {
    fill: none;
    stroke: var(--mr-hit);
    stroke-width: 3;
    filter: drop-shadow(0 0 10px var(--mr-hit));
    animation: current-halo-pulse 640ms ease-in-out infinite alternate;
  }
  .playhead-glow {
    stroke: var(--mr-hit);
    stroke-width: 14;
    stroke-linecap: round;
    opacity: 0.32;
  }
  .playhead {
    stroke: var(--mr-hit);
    stroke-width: 4.5;
    stroke-linecap: round;
    filter: drop-shadow(0 0 10px var(--mr-hit));
  }
  .playhead-beacon {
    fill: var(--mr-hit);
    stroke: var(--mr-ink);
    stroke-opacity: 0.72;
    stroke-width: 1.25;
    filter: drop-shadow(0 0 8px var(--mr-hit));
  }
  @keyframes current-halo-pulse {
    from {
      opacity: 0.72;
    }
    to {
      opacity: 1;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .current-halo-aura,
    .current-halo {
      animation: none;
      opacity: 0.95;
    }
  }
</style>
