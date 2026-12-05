<script lang="ts">
  import type { BattlePhase, GameView } from "@morse/application";

  let {
    view,
    onAction,
  }: {
    view: GameView;
    onAction: (action: "createRoom" | "leaveRoom" | "enableHostAudio") => void;
  } = $props();

  const PHASE_LABELS: Record<BattlePhase, string> = {
    collect: "集計",
    count_in: "カウント",
    ended: "終了",
    example: "お手本",
    lobby: "ロビー",
    perform: "入力",
    prepare: "準備",
    question: "お題",
    resolve: "結果",
  };
</script>

<section aria-labelledby="host-heading" class="panel-section">
  <h2 class="panel-heading" id="host-heading">
    ホスト画面
    {#if view.isTestFixture}<span class="test-badge">テスト表示</span>{/if}
  </h2>
  <p class="panel-status">
    部屋: {view.roomId ?? "未作成（L-06で作成できます）"}
  </p>

  <div class="actions">
    <button
      aria-describedby="host-hint"
      disabled={!view.availability.createRoom}
      onclick={() => onAction("createRoom")}
      type="button"
    >
      部屋を作成
    </button>
    <button
      aria-describedby="host-hint"
      disabled={!view.availability.enableHostAudio}
      onclick={() => onAction("enableHostAudio")}
      type="button"
    >
      音声を有効化
    </button>
    <button
      aria-describedby="host-hint"
      disabled={!view.availability.leaveRoom}
      onclick={() => onAction("leaveRoom")}
      type="button"
    >
      部屋を退出
    </button>
    <button aria-describedby="host-hint" disabled type="button">
      戦闘を開始
    </button>
  </div>
  <p class="hint" id="host-hint">
    fixture の操作は成功またはエラーコードを返します。戦闘開始と音声は未実装です（L-06 / L-07）。
  </p>

  <table>
    <caption>ホストの表示（fixture のテスト値）</caption>
    <tbody>
      <tr><th scope="row">参加コード</th><td>{view.roomId ?? "—"}</td></tr>
      <tr><th scope="row">参加者</th><td>{view.players.length}人</td></tr>
      <tr>
        <th scope="row">敵HP</th>
        <td>{view.boss.hp} / {view.boss.maxHp}（テスト値）</td>
      </tr>
      <tr><th scope="row">問題数</th><td>—</td></tr>
      <tr>
        <th scope="row">フェーズ</th>
        <td>{PHASE_LABELS[view.phase]}（{view.phase}）</td>
      </tr>
      <tr><th scope="row">得点とダメージ</th><td>—</td></tr>
    </tbody>
  </table>
</section>
