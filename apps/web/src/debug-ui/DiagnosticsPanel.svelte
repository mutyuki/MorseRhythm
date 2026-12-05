<script lang="ts">
  // 表示のみのコンポーネント。状態は持たない。
</script>

<section aria-labelledby="diagnostics-heading" class="panel-section">
  <h2 class="panel-heading" id="diagnostics-heading">診断</h2>
  <p class="panel-status">サーバー未接続のため、診断値はまだありません（L-08以降）。</p>

  <table>
    <caption>診断の表示（未実装の項目は—）</caption>
    <tbody>
      <tr><th scope="row">設定版</th><td>—</td></tr>
      <tr><th scope="row">対象者と除外者</th><td>—</td></tr>
      <tr><th scope="row">同期標本</th><td>—</td></tr>
      <tr><th scope="row">推定誤差</th><td>—</td></tr>
      <tr><th scope="row">時刻表</th><td>—</td></tr>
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
