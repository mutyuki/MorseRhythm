<script lang="ts">
  import type { GameView } from "@morse/application";
  import { createInputAdapter } from "@morse/browser-runtime";
  import type { InputEdge } from "@morse/browser-runtime";

  import type { DebugBattleStatus } from "../bootstrap/debug-battle.js";
  import RhythmBar from "./RhythmBar.svelte";

  let {
    view,
    status,
    selectedIndex,
    inputHeld,
    inputCount,
    onSelect,
    onJoin,
    onReady,
    onInputEdge,
    onSubmitReal,
    onSubmitPerfect,
    onSubmitEmpty,
  }: {
    view: GameView;
    status: DebugBattleStatus;
    selectedIndex: number;
    inputHeld: boolean;
    inputCount: number;
    onSelect: (index: number) => void;
    onJoin: () => void;
    onReady: () => void;
    onInputEdge: (edge: InputEdge) => void;
    onSubmitReal: () => void;
    onSubmitPerfect: () => void;
    onSubmitEmpty: () => void;
  } = $props();

  const self = () => view.players[0];
  const pending = () => self()?.pendingNextRound ?? false;

  let pressButton: HTMLButtonElement | undefined = $state();

  $effect(() => {
    const button = pressButton;
    if (!button) {
      return;
    }
    const adapter = createInputAdapter({
      button,
      documentHost: document,
      emit: (edge) => onInputEdge(edge),
      windowHost: window,
    });
    return () => adapter.dispose();
  });
</script>

<section aria-labelledby="participant-heading" class="panel-section">
  <h2 class="panel-heading" id="participant-heading">
    参加者画面
    <span class="test-badge">模擬モード</span>
  </h2>

  <div class="actions">
    {#each status.participants as participant, index (participant.name)}
      <label>
        <input
          checked={selectedIndex === index}
          onchange={() => onSelect(index)}
          type="radio"
          value={index}
        />
        {participant.name}{participant.pendingNextRound ? "（次問待ち）" : ""}
      </label>
    {/each}
    {#if status.participants.length === 0}
      <span class="hint">ホスト面で参加者を追加してください。</span>
    {/if}
  </div>

  <p class="panel-status">
    接続: {view.connection}（実通信は L-08 で実装）
  </p>

  <div class="actions">
    <button disabled={view.selfPlayerId !== null} onclick={onJoin} type="button">
      参加
    </button>
    <button disabled={view.selfPlayerId === null || pending()} onclick={onReady} type="button">
      準備完了
    </button>
  </div>
  {#if pending()}
    <p class="start-reason">開始後のため、この問題には入れません。次の問題から参加します。</p>
  {/if}

  <RhythmBar example={view.round?.example ?? null} />

  <div class="real-input">
    <button
      bind:this={pressButton}
      class="press-area"
      data-held={inputHeld}
      disabled={view.round === null}
      type="button"
    >
      <span class="press-label">押す</span>
      <span class="press-state">{inputHeld ? "押下中" : "待機"}</span>
    </button>
    <p class="hint">
      スペースキーでも入力できます（入力音は鳴りません）。記録: {inputCount} 音
    </p>
    <button disabled={view.round === null || inputCount === 0} onclick={onSubmitReal} type="button">
      入力を送信
    </button>
  </div>

  <table>
    <caption>自分の割当（実クライアントの読み取り値）</caption>
    <tbody>
      <tr><th scope="row">自分の割当ID</th><td>{view.round?.assignment?.assignmentId ?? "—"}</td></tr>
      <tr><th scope="row">お題</th><td>{view.round?.example?.reading ?? "—"}</td></tr>
      <tr><th scope="row">符号列</th><td class="hash">{view.round?.example?.notes.map((note) => (note.durationUnits >= 3 ? "-" : ".")).join("") ?? "—"}</td></tr>
      <tr><th scope="row">演奏単位</th><td>{view.round?.example?.frameUnits ?? "—"} 枠（units: {view.round?.example?.notes.at(-1)?.startUnits ?? "—"}）</td></tr>
      <tr><th scope="row">難易度</th><td>{view.round?.example ? (view.round.example.frameUnits <= 32 ? "easy" : "normal") : "—"}</td></tr>
      <tr><th scope="row">自分の得点</th><td>{self()?.score ?? "—"}</td></tr>
      <tr><th scope="row">送信状況</th><td>{self()?.submission ?? "—"}</td></tr>
      <tr>
        <th scope="row">次問参加待ち</th>
        <td>{pending() ? "待ち" : "—"}</td>
      </tr>
    </tbody>
  </table>

  <div class="actions">
    <button disabled={view.round === null} onclick={onSubmitPerfect} type="button">
      正解を送信（テスト）
    </button>
    <button disabled={view.round === null} onclick={onSubmitEmpty} type="button">
      空を送信
    </button>
  </div>
  <p class="hint">
    テスト入力は上のボタンから提出できます。実入力は押下開始と解放を別々に記録します。
  </p>
</section>

<style>
  .real-input {
    display: grid;
    gap: 8px;
    margin: 12px 0;
  }

  .press-area {
    display: grid;
    gap: 4px;
    place-items: center;
    min-height: 120px;
    border: 3px solid #57534e;
    border-radius: 12px;
    background: #fafaf9;
    font-size: 1.25rem;
  }

  .press-area[data-held="true"] {
    background: #fde68a;
    border-color: #b45309;
  }

  .press-label {
    font-size: 1.5rem;
    font-weight: 700;
  }

  .press-state {
    color: #57534e;
    font-size: 0.875rem;
  }
</style>
