<script lang="ts">
  import { onMount } from "svelte";
  import { RESULT_TIMINGS } from "./judge.js";
  import PlayerShape from "./PlayerShape.svelte";
  import { displayNameOf, type SeatPlayer } from "./seat-states.js";

  type Outcome = "CLEAR" | "FAILED" | "ENDED" | "DISCONNECTED";
  type PodiumRank = 1 | 2 | 3;
  type BattleRank = "S" | "A" | "B" | "C";
  type BattleSummary = {
    readonly completedRounds: number;
    readonly maxComboStreak: number;
    readonly maxRounds: number;
    readonly rank: BattleRank;
    readonly teamPerfectRate: number;
  };

  const OUTCOME_SUBTITLES: Record<Outcome, string> = {
    CLEAR: "ボス撃破！",
    FAILED: "あと少しで倒せた！もう一回いこう！",
    ENDED: "全員が切断されました",
    DISCONNECTED: "ホストの接続が切れました",
  };

  const RANK_LABELS: Record<PodiumRank, string> = {
    1: "1ST",
    2: "2ND",
    3: "3RD",
  };

  const SHARDS = Array.from({ length: 24 }, (_, index) => {
    const angle = index * 15;
    const size = 12 + ((index * 5) % 11);
    const distance = 240 + ((index * 73) % 241);
    const spin = (index % 2 === 0 ? 1 : -1) * (180 + ((index * 47) % 240));
    const tone = index % 2 === 0 ? "enemy" : "hit";
    const shape =
      index % 3 === 0 ? "diamond" : index % 3 === 1 ? "triangle" : "rect";
    return { index, angle, size, distance, spin, tone, shape };
  });

  let {
    outcome,
    totalScore,
    players = [],
    stepMs,
    maxRounds,
    battleSummary,
  }: {
    outcome: Outcome;
    totalScore: number;
    players?: readonly (SeatPlayer & { readonly totalScore: number })[];
    stepMs?: number | undefined;
    maxRounds?: number | undefined;
    battleSummary?: BattleSummary | undefined;
  } = $props();

  let animatedStepMs = $state(0);

  onMount(() => {
    if (stepMs !== undefined) {
      return;
    }
    const milestones = [
      RESULT_TIMINGS.coreBurstMs,
      RESULT_TIMINGS.clearMs,
      RESULT_TIMINGS.scoreMs,
      RESULT_TIMINGS.startMs,
    ];
    const timers = milestones.map((ms) =>
      setTimeout(() => {
        animatedStepMs = Math.max(animatedStepMs, ms);
      }, ms)
    );
    return () => {
      for (const timer of timers) {
        clearTimeout(timer);
      }
    };
  });

  const activeStepMs = $derived(stepMs ?? animatedStepMs);
  const showBurst = $derived(outcome === "CLEAR" && activeStepMs >= 0);
  const showDangerPulse = $derived(outcome !== "CLEAR" && activeStepMs >= 0);
  const showTitle = $derived(activeStepMs >= RESULT_TIMINGS.clearMs);
  const showScore = $derived(activeStepMs >= RESULT_TIMINGS.scoreMs);
  const subtitle = $derived.by(() => {
    if (outcome === "CLEAR" && battleSummary) {
      return `${battleSummary.completedRounds}問でボス撃破！`;
    }
    if (outcome === "FAILED") {
      const rounds = battleSummary?.maxRounds ?? maxRounds;
      if (rounds !== undefined) {
        return `${rounds}問終了・あと少し！`;
      }
    }
    return OUTCOME_SUBTITLES[outcome];
  });

  const rankedEntries = $derived.by(() => {
    const sorted = [...players].sort((a, b) => b.totalScore - a.totalScore);
    let currentRank = 0;
    return sorted.map((player, index) => {
      if (index === 0 || player.totalScore !== sorted[index - 1]?.totalScore) {
        currentRank = index + 1;
      }
      const rank: PodiumRank | null =
        player.totalScore > 0 && currentRank <= 3
          ? (currentRank as PodiumRank)
          : null;
      return { index, player, rank };
    });
  });

  const gridColumns = $derived(Math.max(1, Math.min(rankedEntries.length, 4)));
</script>

<div class="result" data-outcome={outcome}>
  {#if outcome === "CLEAR"}
    <div class="burst" aria-hidden="true">
      <div class="core-flash" class:visible={showBurst}></div>
      <div class="shockwave" class:visible={showBurst}></div>
      {#each SHARDS as shard (shard.index)}
        <span
          class="shard"
          class:visible={showBurst}
          data-tone={shard.tone}
          data-shape={shard.shape}
          style={`--angle:${shard.angle}deg;--size:${shard.size}px;--dist:${shard.distance}px;--spin:${shard.spin}deg`}
        ></span>
      {/each}
    </div>
  {:else}
    <div class="danger-vignette" class:visible={showDangerPulse} aria-hidden="true"></div>
  {/if}

  {#if showTitle}
    <header class="heading">
      <h1 class:compact={outcome === "DISCONNECTED"}>{outcome}</h1>
      <p class="subtitle">{subtitle}</p>
    </header>
  {/if}

  {#if showScore}
    <div class="board">
      {#if rankedEntries.length > 0}
        <div class="scores" style={`--cols:${gridColumns}`}>
          {#each rankedEntries as entry (entry.player.playerId)}
            <div
              class="score"
              class:mvp={entry.rank === 1}
              data-rank={entry.rank ?? undefined}
              style={`--delay:${entry.index * 60}ms`}
            >
              {#if entry.rank !== null}
                <span class="badge" data-rank={entry.rank}>{RANK_LABELS[entry.rank]}</span>
              {/if}
              <div class="avatar">
                <PlayerShape shape={entry.player.avatarShape} coreShape={entry.player.avatarCoreShape} />
              </div>
              <div class="details">
                <p class="value">{entry.player.totalScore}</p>
                <p class="label">{displayNameOf(entry.player, players)}</p>
              </div>
            </div>
          {/each}
        </div>
      {/if}
      {#if battleSummary}
        <div class="summary-bar" aria-label="バトル戦績">
          <span class="summary-pill summary-rank" data-rank={battleSummary.rank}>
            ランク {battleSummary.rank}
          </span>
          <span class="summary-pill">
            最大 {battleSummary.maxComboStreak} コンボ
          </span>
          <span class="summary-pill">
            ぴったり率 {battleSummary.teamPerfectRate}%
          </span>
        </div>
      {/if}
      <p class="total">
        <span class="total-label">チーム合計</span>
        <span class="total-value">{totalScore}</span>
      </p>
    </div>
  {/if}
</div>

<style>
  .result {
    position: absolute;
    inset: 0;
    z-index: 10;
    background: var(--mr-bg);
    pointer-events: none;
    overflow: hidden;
  }
  .burst {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    pointer-events: none;
  }
  .core-flash {
    position: absolute;
    width: 240px;
    height: 240px;
    border-radius: 50%;
    background: radial-gradient(
      circle,
      var(--mr-ink) 0%,
      var(--mr-hit) 36%,
      color-mix(in srgb, var(--mr-enemy) 58%, transparent) 68%,
      transparent 100%
    );
    opacity: 0;
    transform: scale(0.45);
  }
  .core-flash.visible {
    animation: core-flash 380ms ease-out forwards;
  }
  .shockwave {
    position: absolute;
    width: 700px;
    height: 700px;
    border-radius: 50%;
    border: 6px solid var(--mr-hit);
    box-shadow:
      0 0 32px color-mix(in srgb, var(--mr-hit) 78%, transparent),
      inset 0 0 24px color-mix(in srgb, var(--mr-enemy) 64%, transparent);
    opacity: 0;
    transform: scale(0.08);
  }
  .shockwave.visible {
    animation: shockwave 500ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
  }
  .shard {
    position: absolute;
    width: var(--size);
    height: var(--size);
    opacity: 0;
    transform: rotate(var(--angle)) translateY(0) rotate(0deg);
  }
  .shard[data-tone="enemy"] {
    background: var(--mr-enemy);
  }
  .shard[data-tone="hit"] {
    background: var(--mr-hit);
  }
  .shard[data-shape="diamond"] {
    clip-path: polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%);
  }
  .shard[data-shape="triangle"] {
    clip-path: polygon(50% 0%, 100% 100%, 0% 100%);
  }
  .shard[data-shape="rect"] {
    border-radius: 1px;
  }
  .shard.visible {
    animation: burst 500ms cubic-bezier(0.15, 0.85, 0.25, 1) forwards;
  }
  .danger-vignette {
    position: absolute;
    inset: 0;
    pointer-events: none;
    background: radial-gradient(
      ellipse at center,
      transparent 40%,
      color-mix(in srgb, var(--mr-enemy) 26%, transparent) 100%
    );
    box-shadow: inset 0 0 96px color-mix(in srgb, var(--mr-enemy) 36%, transparent);
    opacity: 0;
  }
  .danger-vignette.visible {
    animation: danger-pulse 1.8s ease-in-out infinite;
  }
  .heading {
    position: absolute;
    top: 26px;
    left: 40px;
    right: 40px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    animation: reveal-up 280ms ease-out both;
  }
  h1 {
    margin: 0;
    text-align: center;
    font-size: 128px;
    line-height: 1;
    letter-spacing: 0.08em;
    color: var(--mr-ink);
    animation: banner-pop 340ms cubic-bezier(0.22, 1, 0.36, 1) both;
  }
  .result[data-outcome="CLEAR"] h1 {
    color: var(--mr-hit);
    text-shadow:
      0 0 24px color-mix(in srgb, var(--mr-hit) 60%, transparent),
      0 0 56px color-mix(in srgb, var(--mr-hit) 32%, transparent);
    animation:
      banner-pop 340ms cubic-bezier(0.22, 1, 0.36, 1) both,
      clear-shimmer 2.2s ease-in-out 340ms infinite;
  }
  .result[data-outcome="FAILED"] h1,
  .result[data-outcome="DISCONNECTED"] h1,
  .result[data-outcome="ENDED"] h1 {
    color: var(--mr-enemy);
    text-shadow:
      0 0 26px color-mix(in srgb, var(--mr-enemy) 65%, transparent),
      0 0 58px color-mix(in srgb, var(--mr-enemy) 34%, transparent);
  }
  h1.compact {
    font-size: 96px;
    line-height: 1.05;
    letter-spacing: 0.05em;
  }
  .subtitle {
    margin: 0;
    font-size: 28px;
    line-height: 1.2;
    letter-spacing: 0.05em;
    color: var(--mr-ink);
    text-align: center;
  }
  .result[data-outcome="CLEAR"] .subtitle {
    color: var(--mr-ink);
    text-shadow: 0 0 18px color-mix(in srgb, var(--mr-hit) 45%, transparent);
  }
  .result[data-outcome="FAILED"] .subtitle {
    color: var(--mr-ink);
    text-shadow: 0 0 18px color-mix(in srgb, var(--mr-enemy) 58%, transparent);
  }
  .board {
    position: absolute;
    top: 208px;
    left: 48px;
    right: 48px;
    bottom: 122px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 16px;
    animation: reveal-up 320ms ease-out both;
  }
  .scores {
    width: 100%;
    display: grid;
    grid-template-columns: repeat(var(--cols, 1), minmax(0, 280px));
    justify-content: center;
    gap: 20px 18px;
  }
  .score {
    position: relative;
    display: flex;
    align-items: center;
    gap: 14px;
    min-width: 0;
    padding: 16px 18px;
    box-sizing: border-box;
    border: 2px solid color-mix(in srgb, var(--mr-line) 42%, transparent);
    border-radius: 16px;
    background: color-mix(in srgb, var(--mr-ink) 5%, transparent);
    animation: card-enter 320ms cubic-bezier(0.22, 1, 0.36, 1) var(--delay, 0ms) both;
  }
  .score[data-rank="1"] {
    border-color: var(--mr-hit);
    background: color-mix(in srgb, var(--mr-hit) 12%, transparent);
    box-shadow:
      0 0 18px color-mix(in srgb, var(--mr-hit) 36%, transparent),
      inset 0 0 10px color-mix(in srgb, var(--mr-hit) 10%, transparent);
    animation:
      card-enter 320ms cubic-bezier(0.22, 1, 0.36, 1) var(--delay, 0ms) both,
      podium-gold-breathe 2.4s ease-in-out calc(var(--delay, 0ms) + 320ms) infinite;
  }
  .score[data-rank="2"] {
    border-color: color-mix(in srgb, var(--mr-player) 85%, transparent);
    background: color-mix(in srgb, var(--mr-player) 10%, transparent);
    box-shadow: 0 0 16px color-mix(in srgb, var(--mr-player) 26%, transparent);
  }
  .score[data-rank="3"] {
    border-color: color-mix(in srgb, var(--mr-ink) 65%, transparent);
    background: color-mix(in srgb, var(--mr-ink) 8%, transparent);
    box-shadow: 0 0 12px color-mix(in srgb, var(--mr-ink) 20%, transparent);
  }
  .badge {
    position: absolute;
    top: -13px;
    right: 14px;
    padding: 3px 12px;
    border-radius: 999px;
    background: var(--mr-hit);
    color: var(--mr-bg);
    font-size: 15px;
    line-height: 1.25;
    letter-spacing: 0.08em;
  }
  .badge[data-rank="1"] {
    background: var(--mr-hit);
    box-shadow: 0 0 12px color-mix(in srgb, var(--mr-hit) 68%, transparent);
  }
  .badge[data-rank="2"] {
    background: var(--mr-player);
    box-shadow: 0 0 10px color-mix(in srgb, var(--mr-player) 58%, transparent);
  }
  .badge[data-rank="3"] {
    background: var(--mr-ink);
    box-shadow: 0 0 10px color-mix(in srgb, var(--mr-ink) 42%, transparent);
  }
  .avatar {
    width: 56px;
    height: 56px;
    flex: none;
  }
  .details {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
    flex: 1;
  }
  .value {
    margin: 0;
    font-size: 46px;
    line-height: 1.02;
    font-variant-numeric: tabular-nums;
  }
  .score[data-rank="1"] .value {
    color: var(--mr-hit);
  }
  .score[data-rank="2"] .value {
    color: var(--mr-player);
  }
  .score[data-rank="3"] .value {
    color: var(--mr-ink);
  }
  .label {
    margin: 0;
    font-size: 20px;
    line-height: 1.2;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .summary-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 14px;
  }
  .summary-pill {
    padding: 8px 22px;
    border: 2px solid color-mix(in srgb, var(--mr-line) 46%, transparent);
    border-radius: 999px;
    background: color-mix(in srgb, var(--mr-ink) 7%, transparent);
    font-size: 24px;
    line-height: 1.15;
    letter-spacing: 0.05em;
    font-variant-numeric: tabular-nums;
    color: var(--mr-ink);
    white-space: nowrap;
  }
  .summary-rank[data-rank="S"] {
    border-color: var(--mr-hit);
    background: color-mix(in srgb, var(--mr-hit) 16%, transparent);
    color: var(--mr-hit);
    box-shadow: 0 0 18px color-mix(in srgb, var(--mr-hit) 42%, transparent);
  }
  .summary-rank[data-rank="A"] {
    border-color: var(--mr-player);
    background: color-mix(in srgb, var(--mr-player) 15%, transparent);
    color: var(--mr-player);
    box-shadow: 0 0 16px color-mix(in srgb, var(--mr-player) 36%, transparent);
  }
  .summary-rank[data-rank="B"] {
    border-color: color-mix(in srgb, var(--mr-ink) 72%, transparent);
    background: color-mix(in srgb, var(--mr-ink) 12%, transparent);
    color: var(--mr-ink);
  }
  .summary-rank[data-rank="C"] {
    border-color: color-mix(in srgb, var(--mr-enemy) 72%, transparent);
    background: color-mix(in srgb, var(--mr-enemy) 14%, transparent);
    color: var(--mr-ink);
  }
  .total {
    margin: 0;
    display: inline-flex;
    align-items: baseline;
    justify-content: center;
    gap: 16px;
    padding: 10px 32px;
    border: 2px solid color-mix(in srgb, var(--mr-player) 82%, transparent);
    border-radius: 999px;
    background: color-mix(in srgb, var(--mr-player) 12%, transparent);
    box-shadow:
      0 0 24px color-mix(in srgb, var(--mr-player) 32%, transparent),
      inset 0 0 12px color-mix(in srgb, var(--mr-player) 12%, transparent);
    font-size: 34px;
    line-height: 1.15;
    letter-spacing: 0.05em;
    font-variant-numeric: tabular-nums;
    text-align: center;
    color: var(--mr-ink);
  }
  .total-label {
    font-size: 26px;
    letter-spacing: 0.08em;
    color: color-mix(in srgb, var(--mr-player) 88%, var(--mr-ink));
  }
  .total-value {
    color: var(--mr-ink);
    text-shadow: 0 0 14px color-mix(in srgb, var(--mr-player) 55%, transparent);
  }
  @keyframes core-flash {
    0% {
      opacity: 0.95;
      transform: scale(0.45);
    }
    30% {
      opacity: 0.85;
      transform: scale(1.25);
    }
    100% {
      opacity: 0;
      transform: scale(1.8);
    }
  }
  @keyframes shockwave {
    0% {
      opacity: 1;
      transform: scale(0.08);
    }
    45% {
      opacity: 0.72;
    }
    100% {
      opacity: 0;
      transform: scale(1.18);
    }
  }
  @keyframes burst {
    0% {
      opacity: 1;
      transform: rotate(var(--angle)) translateY(0) rotate(0deg) scale(1.15);
    }
    72% {
      opacity: 0.92;
    }
    100% {
      opacity: 0;
      transform: rotate(var(--angle)) translateY(var(--dist)) rotate(var(--spin)) scale(0.45);
    }
  }
  @keyframes danger-pulse {
    0%, 100% {
      opacity: 0.92;
    }
    50% {
      opacity: 0.45;
    }
  }
  @keyframes banner-pop {
    0% {
      opacity: 0;
      transform: scale(1.18) translateY(8px);
    }
    65% {
      opacity: 1;
      transform: scale(0.985) translateY(0);
    }
    100% {
      opacity: 1;
      transform: scale(1) translateY(0);
    }
  }
  @keyframes clear-shimmer {
    0%, 100% {
      filter: brightness(1);
      text-shadow:
        0 0 24px color-mix(in srgb, var(--mr-hit) 60%, transparent),
        0 0 56px color-mix(in srgb, var(--mr-hit) 32%, transparent);
    }
    50% {
      filter: brightness(1.12);
      text-shadow:
        0 0 18px color-mix(in srgb, var(--mr-ink) 55%, transparent),
        0 0 42px color-mix(in srgb, var(--mr-hit) 88%, transparent),
        0 0 76px color-mix(in srgb, var(--mr-hit) 48%, transparent);
    }
  }
  @keyframes reveal-up {
    from {
      opacity: 0;
      transform: translateY(14px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }
  @keyframes card-enter {
    from {
      opacity: 0;
      transform: translateY(18px) scale(0.95);
    }
    to {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
  }
  @keyframes podium-gold-breathe {
    0%, 100% {
      box-shadow:
        0 0 18px color-mix(in srgb, var(--mr-hit) 34%, transparent),
        inset 0 0 10px color-mix(in srgb, var(--mr-hit) 10%, transparent);
    }
    50% {
      box-shadow:
        0 0 32px color-mix(in srgb, var(--mr-hit) 60%, transparent),
        inset 0 0 16px color-mix(in srgb, var(--mr-hit) 18%, transparent);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .core-flash.visible,
    .shockwave.visible,
    .shard.visible,
    .heading,
    h1,
    .result[data-outcome="CLEAR"] h1,
    .board,
    .score,
    .score[data-rank="1"] {
      animation: none;
    }
    .danger-vignette.visible {
      animation: none;
      opacity: 0.65;
    }
  }
</style>
