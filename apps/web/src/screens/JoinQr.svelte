<script lang="ts">
  import { renderSVG } from "uqr";

  let { value }: { value: string } = $props();
  const svg = $derived(
    renderSVG(value, { border: 2, blackColor: "#1c1917", whiteColor: "#ffffff" })
      .replace("<svg", '<svg role="img" aria-label="参加用QRコード"')
  );
</script>

<div class="qr">{@html svg}</div>
