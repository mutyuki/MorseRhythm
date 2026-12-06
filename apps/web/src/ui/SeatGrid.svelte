<script lang="ts">
  import PlayerShape from "./PlayerShape.svelte";
  import { displayNameOf, seatLabel, seatStatus, type SeatPlayer } from "./seat-states.js";

  let {
    players = [],
    verdicts = {},
    verdictSeq = {},
    showScore = false,
  }: {
    players?: readonly SeatPlayer[];
    verdicts?: Readonly<Record<string, "perfect" | "close" | "miss" | undefined>>;
    verdictSeq?: Readonly<Record<string, number | undefined>>;
    showScore?: boolean;
  } = $props();

  const VERDICT_GLYPHS: Record<"perfect" | "close" | "miss", string> = {
    perfect: "◎",
    close: "○",
    miss: "×",
  };
</script>

<div class="grid" aria-label="参加者">
  {#each Array.from({ length: 8 }, (_, index) => index) as index}
    {@const player = players[index]}
    {@const status = player ? seatStatus(player) : null}
    {@const label = player ? seatLabel(player) : ""}
    {@const verdict = player ? verdicts[player.playerId] : undefined}
    {@const seq = player ? (verdictSeq[player.playerId] ?? 0) : 0}
    {@const hasScore = player !== undefined && player.score !== null && player.score !== undefined}
    {@const numericScore = hasScore ? (player.score ?? 0) : null}
    {@const displayScore = status === "normal" && (showScore || hasScore)}
    {@const submitted = status === "normal" && player?.submission === "submitted"}
    <div
      class="seat"
      class:empty={!player}
      class:inactive={status !== null && status !== "normal"}
      data-verdict={verdict}
    >
      {#if player}
        {#key player.playerId}
          <div class="seat-content">
            <div class="avatar-wrap">
              {#key seq}
                <div class:inactive={status !== "normal"} class:pop={seq > 0 && verdict !== undefined} class="avatar">
                  <PlayerShape shape={player.avatarShape} coreShape={player.avatarCoreShape} verdict={verdict ?? null} />
                </div>
                {#if verdict && status === "normal"}
                  <span class={['verdict-badge', `verdict-${verdict}`]} aria-hidden="true">
                    {VERDICT_GLYPHS[verdict]}
                  </span>
                {/if}
              {/key}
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
                  <span
                    class="round-score"
                    class:pending={!hasScore}
                    class:perfect={numericScore === 100}
                    class:high={numericScore !== null && numericScore >= 80 && numericScore < 100}
                  >
                    {hasScore ? player.score : "—"}
                  </span>
                {/if}
              </div>
            {/if}
          </div>
        {/key}
      {:else}
        <span class="seat-number" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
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
  .seat.empty {
    justify-content: flex-start;
  }
  .seat-number {
    margin-left: 14px;
    font-size: 20px;
    line-height: 1;
    letter-spacing: 0.08em;
    font-variant-numeric: tabular-nums;
    color: color-mix(in srgb, var(--mr-ink) 20%, transparent);
    user-select: none;
  }
  .seat-content {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-width: 0;
    animation: seat-join 280ms cubic-bezier(0.22, 1.25, 0.36, 1) both;
  }
  @keyframes seat-join {
    from {
      opacity: 0;
      transform: scale(0.84);
    }
    to {
      opacity: 1;
      transform: scale(1);
    }
  }
  .seat[data-verdict="perfect"] {
    background: color-mix(in srgb, var(--mr-judge-perfect) 14%, transparent);
  }
  .seat[data-verdict="close"] {
    background: color-mix(in srgb, var(--mr-judge-close) 14%, transparent);
  }
  .seat[data-verdict="miss"] {
    background: color-mix(in srgb, var(--mr-judge-miss) 16%, transparent);
  }
  .avatar-wrap {
    position: relative;
    width: 50px;
    height: 50px;
    flex: none;
  }
  .avatar {
    width: 50px;
    height: 50px;
    transform-origin: center;
  }
  .avatar.pop {
    animation: avatar-verdict-pop 220ms cubic-bezier(0.22, 1.3, 0.36, 1);
  }
  @keyframes avatar-verdict-pop {
    0% { transform: scale(1); }
    42% { transform: scale(1.22); }
    100% { transform: scale(1); }
  }
  .avatar.inactive { opacity: 0.4; filter: grayscale(1); }
  .verdict-badge {
    position: absolute;
    right: -4px;
    bottom: -4px;
    width: 22px;
    height: 22px;
    border-radius: 999px;
    display: grid;
    place-items: center;
    font-size: 13px;
    line-height: 1;
    font-weight: 900;
    border: 2px solid var(--mr-bg);
    box-sizing: border-box;
    pointer-events: none;
    animation: avatar-verdict-pop 220ms cubic-bezier(0.22, 1.3, 0.36, 1);
  }
  .verdict-badge.verdict-perfect {
    background: var(--mr-judge-perfect);
    color: var(--mr-bg);
    box-shadow: 0 0 8px color-mix(in srgb, var(--mr-judge-perfect) 75%, transparent);
  }
  .verdict-badge.verdict-close {
    background: var(--mr-judge-close);
    color: var(--mr-bg);
    box-shadow: 0 0 8px color-mix(in srgb, var(--mr-judge-close) 70%, transparent);
  }
  .verdict-badge.verdict-miss {
    background: var(--mr-judge-miss);
    color: var(--mr-ink);
    box-shadow: 0 0 8px color-mix(in srgb, var(--mr-judge-miss) 75%, transparent);
  }
  .info {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 3px;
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
    align-self: flex-start;
    max-width: 100%;
    padding: 2px 8px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--mr-wait) 20%, transparent);
    border: 1px solid color-mix(in srgb, var(--mr-wait) 55%, transparent);
    font-size: 15px;
    font-weight: 900;
    line-height: 1.1;
    color: var(--mr-wait);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    box-sizing: border-box;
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
    color: color-mix(in srgb, var(--mr-ink) 88%, transparent);
  }
  .round-score.high {
    color: var(--mr-hit);
    text-shadow: 0 0 8px color-mix(in srgb, var(--mr-hit) 55%, transparent);
  }
  .round-score.perfect {
    color: var(--mr-judge-perfect);
    text-shadow:
      0 0 10px color-mix(in srgb, var(--mr-judge-perfect) 80%, transparent),
      0 0 18px color-mix(in srgb, var(--mr-judge-perfect) 45%, transparent);
  }
  .round-score.pending {
    color: color-mix(in srgb, var(--mr-ink) 45%, transparent);
  }
  @media (prefers-reduced-motion: reduce) {
    .seat {
      transition: none;
    }
    .seat-content,
    .avatar.pop,
    .verdict-badge {
      animation: none;
    }
  }
</style>
