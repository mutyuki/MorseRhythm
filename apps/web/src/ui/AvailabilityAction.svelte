<script lang="ts">
  let {
    label,
    enabled = true,
    reason = null,
    pending = false,
    onaction,
  }: {
    label: string;
    enabled?: boolean;
    reason?: string | null;
    pending?: boolean;
    onaction?: () => void;
  } = $props();

  const blocked = $derived(!enabled || pending);
</script>

<div class="wrap">
  <button
    aria-disabled={blocked ? "true" : "false"}
    class:disabled={!enabled}
    class:pending
    disabled={blocked}
    onclick={() => {
      if (!blocked) {
        onaction?.();
      }
    }}
    type="button"
  >
    {pending ? "処理中…" : label}
  </button>
  {#if !enabled && reason}<p class="reason">{reason}</p>{/if}
</div>

<style>
  .wrap { display: grid; justify-items: center; gap: 8px; }
  button {
    min-width: 200px;
    padding: 18px 32px;
    border: 4px solid var(--mr-enemy);
    border-radius: var(--mr-radius-button);
    background: transparent;
    color: var(--mr-ink);
    font: inherit;
    font-size: 32px;
    cursor: pointer;
  }
  button.disabled { opacity: 0.4; pointer-events: none; }
  .reason { margin: 0; font-size: 24px; color: var(--mr-wait); }
</style>
