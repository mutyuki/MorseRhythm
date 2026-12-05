<script lang="ts">
  let { children }: { children?: import("svelte").Snippet } = $props();
</script>

<div class="stage">
  <div class="layer">{@render children?.()}</div>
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
    width: min(100vw, calc(100dvh * 16 / 9));
    height: min(100dvh, calc(100vw * 9 / 16));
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
    transform: scale(calc(min(100vw, calc(100dvh * 16 / 9)) / 1280));
  }
</style>
