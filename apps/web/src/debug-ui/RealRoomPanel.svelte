<script lang="ts">
  import { onMount } from "svelte";

  import {
    createRealRoomSession,
    type RealRoomSnapshot,
  } from "../bootstrap/real-room.js";
  import { serverOrigin } from "../bootstrap/server-config.js";

  const session = createRealRoomSession();
  let snapshot: RealRoomSnapshot = $state(session.snapshot());
  let roomCodeInput = $state("");

  onMount(() => {
    const stop = session.subscribe(() => {
      snapshot = session.snapshot();
    });
    return () => {
      stop();
      session.dispose();
    };
  });

  async function createHost() {
    await session.createHost(serverOrigin);
    snapshot = session.snapshot();
  }

  async function join() {
    await session.join(serverOrigin, roomCodeInput.trim());
    snapshot = session.snapshot();
  }
</script>

<section aria-labelledby="real-room-heading" class="panel-section">
  <h2 class="panel-heading" id="real-room-heading">実通信（WebSocket）</h2>
  <p class="hint">接続先: {serverOrigin || "未設定（VITE_SERVER_ORIGIN）"}</p>

  {#if snapshot.state.kind === "host"}
    <p class="panel-status">部屋コード: {snapshot.state.roomCode}</p>
  {:else if snapshot.state.kind === "joined"}
    <p class="panel-status">参加中の部屋コード: {snapshot.state.roomCode}</p>
  {:else if snapshot.state.kind === "error"}
    <p class="start-reason">接続エラー: {snapshot.state.code}</p>
  {/if}

  <div class="actions">
    <button onclick={createHost} type="button">実通信で部屋を作成</button>
  </div>

  <div class="actions">
    <label>
      部屋コード
      <input bind:value={roomCodeInput} maxlength="6" size="8" />
    </label>
    <button disabled={roomCodeInput.trim().length === 0} onclick={join} type="button">
      実通信で参加
    </button>
  </div>

  <table>
    <caption>接続と部屋の状態（サーバーsnapshot）</caption>
    <tbody>
      <tr><th scope="row">接続</th><td>{snapshot.connection}{snapshot.errorCode ? `（${snapshot.errorCode}）` : ""}</td></tr>
      <tr><th scope="row">フェーズ</th><td>{snapshot.phase}</td></tr>
      <tr><th scope="row">敵HP</th><td>{snapshot.bossHp ?? "—"}</td></tr>
      <tr><th scope="row">ラウンド</th><td>{snapshot.roundId ?? "—"}</td></tr>
    </tbody>
  </table>
  <p class="hint">
    別タブ・別ブラウザーで同じ部屋コードに参加すると、同じHP・問題・結果を表示します。
  </p>
</section>
