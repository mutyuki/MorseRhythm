<script lang="ts">
  import type { GameView } from "@morse/application";

  let { view }: { view: GameView } = $props();
</script>

<section aria-labelledby="diagnostics-heading" class="panel-section">
  <h2 class="panel-heading" id="diagnostics-heading">
    診断画面
    {#if view.isTestFixture}<span class="test-badge">テスト表示</span>{/if}
  </h2>
  <p class="panel-status">
    接続: {view.connection}（実通信はL-08で実装）
  </p>

  <table>
    <caption>診断の表示（fixture のテスト値）</caption>
    <tbody>
      <tr><th scope="row">設定版</th><td>—</td></tr>
      <tr><th scope="row">対象者と除外者</th><td>{view.players.length}人 / 除外0人</td></tr>
      <tr><th scope="row">同期標本</th><td>—</td></tr>
      <tr><th scope="row">推定誤差</th><td>{view.diagnostics.clockOffsetMs ?? "—"}</td></tr>
      <tr><th scope="row">時刻表</th><td>{view.timing.nowServerMonoMs} ms（テスト時計）</td></tr>
      <tr><th scope="row">提出期限</th><td>—</td></tr>
      <tr><th scope="row">確定ID</th><td>—</td></tr>
      <tr><th scope="row">エラー</th><td>—</td></tr>
    </tbody>
  </table>

  <h3 class="panel-heading">テスト操作</h3>
  <p class="hint" id="diagnostics-hint">
    実戦操作とは分けて表示します。偽時計・入力・切断・遅延・重複提出はL-02以降で実装します。
  </p>
  <div class="actions">
    <button aria-describedby="diagnostics-hint" disabled type="button">偽時計を進める</button>
    <button aria-describedby="diagnostics-hint" disabled type="button">偽時計をリセット</button>
    <button aria-describedby="diagnostics-hint" disabled type="button">正解入力</button>
    <button aria-describedby="diagnostics-hint" disabled type="button">誤入力</button>
    <button aria-describedby="diagnostics-hint" disabled type="button">切断</button>
    <button aria-describedby="diagnostics-hint" disabled type="button">通信遅延</button>
    <button aria-describedby="diagnostics-hint" disabled type="button">重複提出</button>
  </div>
</section>
