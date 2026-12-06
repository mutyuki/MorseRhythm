<script lang="ts">
  import PlayerShape from "./PlayerShape.svelte";
  import { displayNameOf, seatLabel, seatStatus, type SeatPlayer } from "./seat-states.js";

  let {
    players = [],
    verdicts = {},
  }: {
    players?: readonly SeatPlayer[];
    verdicts?: Readonly<Record<string, "perfect" | "close" | "miss" | undefined>>;
  } = $props();
</script>

<div class="grid" aria-label="参加者">
  {#each Array.from({ length: 8 }, (_, index) => index) as index}
    {@const player = players[index]}
    <div class="seat" class:empty={!player}>
      {#if player}
        <div class:inactive={seatStatus(player) !== "normal"} class="avatar">
          <PlayerShape shape={player.avatarShape} coreShape={player.avatarCoreShape} verdict={verdicts[player.playerId] ?? null} />
        </div>
        <p class="name">{displayNameOf(player, players)}</p>
        {#if seatLabel(player)}
          <p class="status">{seatLabel(player)}</p>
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
    gap: 12px;
    padding: 4px 12px;
    min-width: 0;
    min-height: 0;
    box-sizing: border-box;
    border-right: 1px solid var(--mr-line);
    border-bottom: 1px solid var(--mr-line);
  }
  .seat:nth-child(4n) { border-right: 0; }
  .seat:nth-child(n + 5) { border-bottom: 0; }
  .avatar { width: 60px; height: 60px; flex: none; }
  .avatar.inactive { opacity: 0.4; filter: grayscale(1); }
  .name { margin: 0; font-size: 18px; overflow: hidden; white-space: nowrap; }
  .status { margin: 0; font-size: 12px; color: var(--mr-wait); }
</style>
