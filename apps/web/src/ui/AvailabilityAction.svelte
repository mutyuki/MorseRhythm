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
    class:active={!blocked}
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
  .wrap { display: grid; justify-items: center; gap: 10px; }
  button {
    min-width: 280px;
    padding: 18px 40px;
    border: 4px solid var(--mr-enemy);
    border-radius: var(--mr-radius-button);
    background: color-mix(in srgb, var(--mr-enemy) 10%, transparent);
    color: var(--mr-ink);
    font: inherit;
    font-size: 40px;
    line-height: 1.15;
    letter-spacing: 0.06em;
    cursor: pointer;
    transition:
      transform 120ms ease,
      background-color 140ms ease,
      box-shadow 140ms ease,
      border-color 140ms ease;
  }
  button.active {
    animation: neon-breathe 2.4s ease-in-out infinite;
  }
  button.active:hover {
    background: color-mix(in srgb, var(--mr-enemy) 24%, transparent);
    box-shadow:
      0 0 18px color-mix(in srgb, var(--mr-enemy) 75%, transparent),
      inset 0 0 14px color-mix(in srgb, var(--mr-enemy) 32%, transparent);
    transform: translateY(-2px);
  }
  button.active:active {
    background: color-mix(in srgb, var(--mr-enemy) 36%, transparent);
    box-shadow:
      0 0 10px color-mix(in srgb, var(--mr-enemy) 65%, transparent),
      inset 0 0 18px color-mix(in srgb, var(--mr-enemy) 42%, transparent);
    transform: translateY(1px) scale(0.98);
  }
  button:focus-visible {
    outline: 3px solid var(--mr-hit);
    outline-offset: 4px;
  }
  button.disabled {
    opacity: 0.4;
    background: transparent;
    box-shadow: none;
    pointer-events: none;
  }
  button.pending {
    opacity: 0.72;
    cursor: wait;
  }
  .reason { margin: 0; font-size: 24px; color: var(--mr-wait); }
  @keyframes neon-breathe {
    0%, 100% {
      box-shadow:
        0 0 10px color-mix(in srgb, var(--mr-enemy) 45%, transparent),
        inset 0 0 8px color-mix(in srgb, var(--mr-enemy) 16%, transparent);
    }
    50% {
      box-shadow:
        0 0 24px color-mix(in srgb, var(--mr-enemy) 78%, transparent),
        inset 0 0 14px color-mix(in srgb, var(--mr-enemy) 28%, transparent);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    button.active {
      animation: none;
      box-shadow:
        0 0 14px color-mix(in srgb, var(--mr-enemy) 55%, transparent),
        inset 0 0 10px color-mix(in srgb, var(--mr-enemy) 20%, transparent);
    }
  }
</style>
