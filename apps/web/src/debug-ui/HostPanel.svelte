<script lang="ts">
  // 表示のみのコンポーネント。状態は持たない。
</script>

<section aria-labelledby="host-heading" class="panel-section">
  <h2 class="panel-heading" id="host-heading">ホスト</h2>
  <p class="panel-status">部屋: 未作成（L-06で作成できます）</p>

  <div class="actions">
    <button aria-describedby="host-hint" disabled type="button">部屋を作成</button>
    <button aria-describedby="host-hint" disabled type="button">音声を有効化</button>
    <button aria-describedby="host-hint" disabled type="button">戦闘を開始</button>
  </div>
  <p class="hint" id="host-hint">
    部屋・音声・戦闘開始は未実装のため押せません（音声はL-07、部屋と開始はL-06以降）。
  </p>

  <table>
    <caption>ホストの表示（未実装の項目は—）</caption>
    <tbody>
      <tr><th scope="row">参加コード</th><td>—</td></tr>
      <tr><th scope="row">参加者</th><td>未接続（L-08で実装）</td></tr>
      <tr><th scope="row">敵HP</th><td>—</td></tr>
      <tr><th scope="row">問題数</th><td>—</td></tr>
      <tr><th scope="row">フェーズ</th><td>—</td></tr>
      <tr><th scope="row">得点とダメージ</th><td>—</td></tr>
    </tbody>
  </table>
</section>
