<script lang="ts">
  let {
    values = $bindable({ downMs: 200, jitterMs: 0, oneWayMs: 200, upMs: 200 }),
  }: {
    values?: {
      downMs: number;
      jitterMs: number;
      oneWayMs: number;
      upMs: number;
    };
  } = $props();

  function setSymmetric(value: number) {
    values = { ...values, downMs: value, oneWayMs: value, upMs: value };
  }

  function setAsymmetric() {
    values = { ...values, downMs: 180, oneWayMs: 100, upMs: 20 };
  }
</script>

<div class="actions">
  <label>
    片道遅延 {values.oneWayMs}ms
    <input
      max="300"
      min="0"
      oninput={(event) => setSymmetric(Number(event.currentTarget.value))}
      step="10"
      type="range"
      value={values.oneWayMs}
    />
  </label>
  <label>
    ジッター {values.jitterMs}ms
    <input
      max="100"
      min="0"
      oninput={(event) => (values = { ...values, jitterMs: Number(event.currentTarget.value) })}
      step="5"
      type="range"
      value={values.jitterMs}
    />
  </label>
  <button onclick={setAsymmetric} type="button">非対称（上り20/下り180）</button>
  <button onclick={() => setSymmetric(0)} type="button">遅延なし</button>
</div>
