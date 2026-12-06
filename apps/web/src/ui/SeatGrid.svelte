<script lang="ts">
  import PlayerShape from "./PlayerShape.svelte";
  import { displayNameOf, seatLabel, seatStatus, type SeatPlayer } from "./seat-states.js";

  let {
    players = [],
    verdicts = {},
    showScore = false,
  }: {
    players?: readonly SeatPlayer[];
    verdicts?: Readonly<Record<string, "perfect" | "close" | "miss" | undefined>>;
    showScore?: boolean;
  } = $props();
</script>

<div class="grid" aria-label="参加者">
  {#each Array.from({ length: 8 }, (_, index) => index) as index}
    {@const player = players[index]}
    {@const status = player ? seatStatus(player) : null}
    {@const label = player ? seatLabel(player) : ""}
    {@const verdict = player ? verdicts[player.playerId] : undefined}
    {@const hasScore = player !== undefined && player.score !== null && player.score !== undefined}
    {@const displayScore = status === "normal" && (showScore || hasScore)}
    {@const submitted = status === "normal" && player?.submission === "submitted"}
    <div
      class="seat"
      class:empty={!player}
      class:inactive={status !== null && status !== "normal"}
      data-verdict={verdict}
    >
      {#if player}
        <div class:inactive={status !== "normal"} class="avatar">
          <PlayerShape shape={player.avatarShape} coreShape={player.avatarCoreShape} verdict={verdict ?? null} />
        </div>
        <div class="info">
          <p class="name">{displayNameOf(player, players)}</p>
          {#if label}
            <p class="status">{label}</p>
          {/if}
        </div>
        {#if submitted || displayScore}
          <div class="meta">
            {#if submitted}
              <span class="submitted-dot" aria-label="提出済み"></span>
            {/if}
            {#if displayScore}
              <span class="round-score" class:pending={!hasScore}>
                {hasScore ? player.score : "—"}
              </span>
            {/if}
          </div>
        {/if}
      {/if}
    </div>
  {/each}
</div>

<style>
  .grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    grid-template-rows: repeat(2, minmax(0, 1fr));
    box-sizing: border-box;
    width: 1200px;
    height: 140px;
    border: 1px solid var(--mr-line);
    border-radius: 20px;
    overflow: hidden;
  }
  .seat {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 4px 12px;
    min-width: 0;
    min-height: 0;
    box-sizing: border-box;
    border-right: 1px solid var(--mr-line);
    border-bottom: 1px solid var(--mr-line);
    transition: background-color 140ms ease;
  }
  .seat:nth-child(4n) { border-right: 0; }
  .seat:nth-child(n + 5) { border-bottom: 0; }
  .seat[data-verdict="perfect"] {
    background: color-mix(in srgb, var(--mr-judge-perfect) 14%, transparent);
  }
  .seat[data-verdict="close"] {
    background: color-mix(in srgb, var(--mr-judge-close) 14%, transparent);
  }
  .seat[data-verdict="miss"] {
    background: color-mix(in srgb, var(--mr-judge-miss) 16%, transparent);
  }
  .avatar { width: 50px; height: 50px; flex: none; }
  .avatar.inactive { opacity: 0.4; filter: grayscale(1); }
  .info {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 2px;
    min-width: 0;
    flex: 1;
  }
  .name {
    margin: 0;
    font-size: 18px;
    line-height: 1.2;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .seat.inactive .name {
    opacity: 0.65;
  }
  .status {
    margin: 0;
    font-size: 12px;
    line-height: 1.2;
    color: var(--mr-wait);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .meta {
    display: flex;
    align-items: center;
    gap: 8px;
    flex: none;
    margin-left: auto;
  }
  .submitted-dot {
    width: 10px;
    height: 10px;
    border-radius: 999px;
    background: var(--mr-player);
    box-shadow:
      0 0 6px var(--mr-player),
      0 0 12px color-mix(in srgb, var(--mr-player) 70%, transparent);
    flex: none;
  }
  .round-score {
    min-width: 2.2ch;
    text-align: right;
    font-size: 24px;
    line-height: 1;
    font-variant-numeric: tabular-nums;
    color: var(--mr-hit);
  }
  .round-score.pending {
    color: color-mix(in srgb, var(--mr-ink) 45%, transparent);
  }
</style>
