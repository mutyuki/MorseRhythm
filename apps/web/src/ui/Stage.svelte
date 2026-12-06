<script lang="ts">
  import { onMount } from "svelte";
  let { children }: { children?: import("svelte").Snippet } = $props();
  let stage: HTMLDivElement;
  let scaleX = $state(1);
  let scaleY = $state(1);
  onMount(() => {
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      scaleX = entry.contentRect.width / 1280;
      scaleY = entry.contentRect.height / 720;
    });
    observer.observe(stage);
    return () => observer.disconnect();
  });
</script>

<div bind:this={stage} class="stage">
  <div class="layer" style:transform={`scale(${scaleX}, ${scaleY})`}>{@render children?.()}</div>
</div>

<style>
  :global(html, body, #app) {
    height: 100%;
    margin: 0;
    overflow: hidden;
  }
  .stage {
    position: relative;
    box-sizing: border-box;
    width: 100vw;
    height: 100dvh;
    margin: 0 auto;
    overflow: hidden;
    container-type: size;
    background: var(--mr-bg);
    color: var(--mr-ink);
    font-family: var(--mr-font);
    font-weight: var(--mr-font-weight);
  }
  .layer {
    position: absolute;
    inset: 0;
    width: 1280px;
    height: 720px;
    transform-origin: top left;
  }
</style>
