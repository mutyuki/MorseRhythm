<script lang="ts">
  import type { GameView } from "@morse/application";

  import type { DebugBattleStatus } from "../bootstrap/debug-battle.js";
  import RhythmBar from "./RhythmBar.svelte";

  let {
    view,
    status,
    selectedIndex,
    onSelect,
    onJoin,
    onReady,
    onSubmitPerfect,
    onSubmitEmpty,
  }: {
    view: GameView;
    status: DebugBattleStatus;
    selectedIndex: number;
    onSelect: (index: number) => void;
    onJoin: () => void;
    onReady: () => void;
    onSubmitPerfect: () => void;
    onSubmitEmpty: () => void;
  } = $props();

  const self = () => view.players[0];
  const pending = () => self()?.pendingNextRound ?? false;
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
    押下入力・採点表示の実配線は L-07 以降。ここではテスト入力の提出だけを行います。
  </p>
</section>
