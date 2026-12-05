<script lang="ts">
  import type { GameView } from "@morse/application";

  import type {
    DebugConfigInfo,
    DebugSelectionInfo,
  } from "../bootstrap/create-debug-client.js";

  let {
    view,
    config,
    selection,
    clockNowMs,
    measured = null,
    onAdvance,
    onReset,
  }: {
    view: GameView;
    config: DebugConfigInfo;
    selection: DebugSelectionInfo;
    clockNowMs: number;
    measured?: {
      readonly clockOffsetMs: number | null;
      readonly rttMs: number | null;
      readonly submitDeadlineServerMonoMs: number | null;
      readonly syncQuality: string;
    } | null;
    onAdvance: () => void;
    onReset: () => void;
  } = $props();

  import DelayControls from "./DelayControls.svelte";
  import { buildLatencyDiagnostics } from "./latency-diagnostics.js";

  let delay = $state({ downMs: 200, jitterMs: 0, oneWayMs: 200, upMs: 200 });
  const latency = $derived(
    buildLatencyDiagnostics(delay, {
      occurredDeltaMs: 0,
      occurredToReceivedMs: delay.oneWayMs,
      uncertaintyMs: Math.max(1, Math.abs(delay.downMs - delay.upMs) / 2),
    })
  );
</script>

<section aria-labelledby="diagnostics-heading" class="panel-section">
  <h2 class="panel-heading" id="diagnostics-heading">
    診断画面
    {#if view.isTestFixture}<span class="test-badge">テスト表示</span>{/if}
  </h2>
  <p class="panel-status">
    接続: {view.connection}（実通信はL-08で実装）
  </p>

  <p class="hint">以下はテスト用の遅延注入です（実測値とは別）。</p>
  <DelayControls bind:values={delay} />
  {#if measured}
    <table>
      <caption>実測の同期・期限（実通信）</caption>
      <tbody>
        <tr><th scope="row">RTT</th><td>{measured.rttMs === null ? "—" : `${Math.round(measured.rttMs)} ms`}</td></tr>
        <tr><th scope="row">時計オフセット</th><td>{measured.clockOffsetMs === null ? "—" : `${Math.round(measured.clockOffsetMs)} ms`}</td></tr>
        <tr><th scope="row">同期品質</th><td>{measured.syncQuality}</td></tr>
        <tr><th scope="row">提出期限</th><td>{measured.submitDeadlineServerMonoMs === null ? "—" : `${Math.round(measured.submitDeadlineServerMonoMs)} ms`}</td></tr>
      </tbody>
    </table>
  {/if}
  <table>
    <caption>同期・遅延の診断（表示専用。採点は発生時刻基準）</caption>
    <tbody>
      <tr><th scope="row">RTT</th><td>{latency.rttMs} ms</td></tr>
      <tr><th scope="row">推定の不確かさ</th><td>±{latency.uncertaintyMs} ms</td></tr>
      <tr><th scope="row">clockModelId</th><td>clock-1（ラウンド開始時に固定）</td></tr>
      <tr><th scope="row">発生時刻のずれ</th><td>{latency.occurredDeltaMs} ms</td></tr>
      <tr><th scope="row">受信時刻基準の参考値</th><td>{latency.receivedDeltaMs} ms（採点には未使用）</td></tr>
      <tr><th scope="row">非対称の推定誤差</th><td>±{latency.asymmetricErrorMs} ms</td></tr>
      <tr><th scope="row">出力時刻（getOutputTimestamp）</th><td>未対応（補正しない）</td></tr>
      <tr><th scope="row">伴奏の予約状態</th><td>commit後に予約</td></tr>
      <tr><th scope="row">提出期限</th><td>入力終了 + 回収猶予</td></tr>
      <tr><th scope="row">確定ID</th><td>{view.roundId ?? "—"}</td></tr>
      <tr><th scope="row">終了理由</th><td>全員切断: all_players_disconnected / ホスト切断: host_disconnected</td></tr>
      <tr><th scope="row">エラー</th><td>{view.diagnostics.adapterErrors.length === 0 ? "なし" : view.diagnostics.adapterErrors.join(", ")}</td></tr>
    </tbody>
  </table>

  <table>
    <caption>提出状態（再送・切断・除外の区別）</caption>
    <thead>
      <tr><th scope="col">状態</th><th scope="col">意味</th></tr>
    </thead>
    <tbody>
      <tr><th scope="row">pending</th><td>接続中で未提出（期限満了は0点・分母に残る）</td></tr>
      <tr><th scope="row">disconnected</th><td>切断（分母から除外）</td></tr>
      <tr><th scope="row">submitted</th><td>受付済み（同じattemptIdの再送は同じACK）</td></tr>
      <tr><th scope="row">excluded</th><td>当問の対象外（分母から除外）</td></tr>
    </tbody>
  </table>

  <table>
    <caption>設定と診断の表示（読み取り専用）</caption>
    <tbody>
      <tr><th scope="row">設定版</th><td>v{config.version}</td></tr>
      <tr><th scope="row">設定hash</th><td class="hash">{config.hash}</td></tr>
      <tr><th scope="row">設定seed</th><td>{config.seed}</td></tr>
      <tr>
        <th scope="row">検証エラー</th>
        <td>
          {#if config.errors.length === 0}
            なし
          {:else}
            {#each config.errors as error (error.path + error.code)}
              <span class="error-code">{error.code}</span> {error.path}
            {/each}
          {/if}
        </td>
      </tr>
      <tr><th scope="row">対象者と除外者</th><td>{view.players.length}人 / 除外0人</td></tr>
      <tr><th scope="row">同期標本</th><td>—</td></tr>
      <tr><th scope="row">推定誤差</th><td>{view.diagnostics.clockOffsetMs ?? "—"}</td></tr>
      <tr><th scope="row">時刻表</th><td>{view.timing.nowServerMonoMs} ms（テスト時計）</td></tr>
      <tr><th scope="row">提出期限</th><td>—</td></tr>
      <tr><th scope="row">確定ID</th><td>—</td></tr>
      <tr><th scope="row">エラー</th><td>—</td></tr>
    </tbody>
  </table>

  <h3 class="panel-heading">出題（読み取り専用）</h3>
  <p class="hint">
    seed {selection.seed} / 選択 {selection.words.length} 語（必要 {selection.required}・プール {selection.available}）。出題の変更はできません。
  </p>
  {#if selection.error}
    <p class="error-code">{selection.error}</p>
  {/if}
  <table>
    <caption>seed付きで選ばれた語（先頭から）</caption>
    <thead>
      <tr>
        <th scope="col">ID</th>
        <th scope="col">語</th>
        <th scope="col">符号</th>
        <th scope="col">units</th>
        <th scope="col">枠</th>
      </tr>
    </thead>
    <tbody>
      {#each selection.words as word (word.id)}
        <tr>
          <td>{word.id}</td>
          <td>{word.text}</td>
          <td class="hash">{word.morse}</td>
          <td>{word.units}</td>
          <td>{word.frameUnits}</td>
        </tr>
      {/each}
    </tbody>
  </table>

  <h3 class="panel-heading">テスト操作（実戦操作とは分離）</h3>
  <p class="hint" id="diagnostics-hint">
    偽時計は表示と期限の確認用です。ゲーム値の編集はできません。正解入力・切断・遅延・重複提出はL-02以降で実装します。
  </p>
  <p class="fake-clock">偽時計: <strong>{clockNowMs} ms</strong></p>
  <div class="actions">
    <button onclick={onAdvance} type="button">偽時計を2秒進める</button>
    <button onclick={onReset} type="button">偽時計をリセット</button>
  </div>
  <div class="actions">
    <button aria-describedby="diagnostics-hint" disabled type="button">正解入力</button>
    <button aria-describedby="diagnostics-hint" disabled type="button">誤入力</button>
    <button aria-describedby="diagnostics-hint" disabled type="button">切断</button>
    <button aria-describedby="diagnostics-hint" disabled type="button">通信遅延</button>
    <button aria-describedby="diagnostics-hint" disabled type="button">重複提出</button>
  </div>
</section>
