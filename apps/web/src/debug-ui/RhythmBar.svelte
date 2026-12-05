<script lang="ts">
  import type { ExampleRhythmView } from "@morse/application";

  let { example }: { example: ExampleRhythmView | null } = $props();
</script>

<div class="rhythm-bar" aria-label="正解リズムバー">
  {#if example}
    <div class="bar-track">
      {#each example.notes as note (note.startUnits)}
        <span
          class="note"
          data-mark={note.durationUnits >= 3 ? "dash" : "dot"}
          style="left: {(note.startUnits / example.frameUnits) * 100}%; width: {(note.durationUnits / example.frameUnits) * 100}%"
        ></span>
      {/each}
      {#each example.rests as rest (rest.startUnits)}
        <span
          class="rest"
          style="left: {(rest.startUnits / example.frameUnits) * 100}%; width: {(rest.durationUnits / example.frameUnits) * 100}%"
        ></span>
      {/each}
    </div>
    <p class="bar-caption">
      枠 {example.frameUnits} 単位・{example.notes.length}音・休符 {example.rests.length}区間（仮表示）
    </p>
  {:else}
    <p class="bar-caption">お題が始まると正解リズムバーを表示します。</p>
  {/if}
</div>

<style>
  .rhythm-bar {
    margin: 8px 0 12px;
  }

  .bar-track {
    position: relative;
    height: 40px;
    overflow: hidden;
    border: 1px solid #a8a29e;
    border-radius: 8px;
    background: #f5f5f4;
  }

  .note {
    position: absolute;
    top: 8px;
    height: 24px;
    border-radius: 4px;
    background: #1d4ed8;
  }

  .note[data-mark="dash"] {
    background: #1e40af;
  }

  .rest {
    position: absolute;
    top: 16px;
    height: 8px;
    background: repeating-linear-gradient(
      90deg,
      #d6d3d1 0 4px,
      transparent 4px 8px
    );
  }

  .bar-caption {
    margin: 4px 0 0;
    color: #57534e;
    font-size: 0.8125rem;
  }
</style>
