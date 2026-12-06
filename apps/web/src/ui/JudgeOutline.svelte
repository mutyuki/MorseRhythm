<script lang="ts">
  import { JUDGE_DURATIONS, type JudgeVerdict } from "./judge.js";

  let {
    verdict,
    eventId,
  }: {
    verdict?: JudgeVerdict | "missed" | null;
    eventId?: number;
  } = $props();

  let active = $state<{ id: number; verdict: JudgeVerdict } | null>(null);
  let lastSeenId = -1;

  $effect(() => {
    if (!verdict || eventId === undefined) {
      return;
    }
    const next = verdict === "missed" ? "miss" : verdict;
    if (eventId <= lastSeenId) {
      return;
    }
    lastSeenId = eventId;
    active = { id: eventId, verdict: next };
    const duration =
      verdict === "missed" ? 1200 : JUDGE_DURATIONS[next];
    const id = eventId;
    const timer = setTimeout(() => {
      if (lastSeenId === id) {
        active = null;
      }
    }, duration);
    return () => clearTimeout(timer);
  });

  const color = $derived(
    active ? `var(--mr-judge-${active.verdict})` : "transparent"
  );
</script>

<div
  aria-hidden="true"
  class="outline"
  data-verdict={active?.verdict ?? "none"}
  style={`--judge-color:${color}`}
></div>

<style>
  .outline {
    position: absolute;
    inset: -6px;
    border: 6px solid var(--judge-color);
    border-radius: 50%;
    box-shadow: 0 0 18px var(--judge-color);
    pointer-events: none;
    transition: border-color 80ms linear, box-shadow 80ms linear;
  }
</style>
