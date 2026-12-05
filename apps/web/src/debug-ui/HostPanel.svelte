<script lang="ts">
  import type { GameView } from "@morse/application";

  import type { DebugBattleStatus } from "../bootstrap/debug-battle.js";
  import { serverOrigin } from "../bootstrap/server-config.js";

  let {
    view,
    status,
    startReason,
    onCreateRoom,
    onAddParticipant,
    onReadyAll,
    onEnableAudio,
    onStart,
    onSubmitAll,
    onRunPerfect,
  }: {
    view: GameView;
    status: DebugBattleStatus;
    startReason: string | null;
    onCreateRoom: () => void;
    onAddParticipant: () => void;
    onReadyAll: () => void;
    onEnableAudio: () => void;
    onStart: () => void;
    onSubmitAll: () => void;
    onRunPerfect: () => void;
  } = $props();

  const PHASE_LABELS: Record<string, string> = {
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
    <span class="test-badge">模擬モード</span>
  </h2>
  <p class="panel-status">
    部屋コード: {view.roomCode ?? view.roomId ?? "未作成"}
  </p>
  <p class="hint">
    接続先: {serverOrigin || "未設定（VITE_SERVER_ORIGIN）"}
  </p>

  <div class="actions">
    <button disabled={view.availability.createRoom === false} onclick={onCreateRoom} type="button">
      部屋を作成
    </button>
    <button onclick={onAddParticipant} type="button">参加者を追加</button>
    <button onclick={onReadyAll} type="button">全員準備</button>
    <button disabled={status.audioEnabled} onclick={onEnableAudio} type="button">
      音声を有効化
    </button>
  </div>
  <p class="hint">
    {status.audioFault
      ? `音声エラー: ${status.audioFault}（採点・HPは変わりません）`
      : status.audioEnabled
        ? "実音声: お手本と伴奏クリックを予約します（入力音は鳴りません）"
        : "「音声を有効化」でAudioContextを開始します。"}
  </p>

  <div class="actions">
    <button disabled={startReason !== null} onclick={onStart} type="button">
      戦闘を開始
    </button>
    <button disabled={!status.started} onclick={onSubmitAll} type="button">
      全員提出（テスト）
    </button>
    <button onclick={onRunPerfect} type="button">
      10人満点×10ラウンド（テスト）
    </button>
  </div>
  {#if startReason}
    <p class="start-reason">{startReason}</p>
  {/if}

  <table>
    <caption>部屋と戦闘の状態</caption>
    <tbody>
      <tr><th scope="row">参加者</th><td>{status.participants.length}人（最大10人）</td></tr>
      <tr>
        <th scope="row">ready</th>
        <td>
          {#each status.participants as participant (participant.name)}
            <span class="ready-chip" data-ready={participant.ready}>
              {participant.name}: {participant.ready ? "ready" : "未ready"}
            </span>
          {/each}
          {#if status.participants.length === 0}—{/if}
        </td>
      </tr>
      <tr><th scope="row">音声</th><td>{status.audioEnabled ? "準備完了（実音声）" : "未準備"}</td></tr>
      <tr><th scope="row">フェーズ</th><td>{PHASE_LABELS[view.phase] ?? view.phase}（{view.phase}）</td></tr>
      <tr>
        <th scope="row">問題数</th>
        <td>{view.round?.completedRounds ?? 0} / {view.round?.maxRounds ?? "—"}</td>
      </tr>
      <tr><th scope="row">敵HP</th><td>{view.boss.hp} / {view.boss.maxHp}</td></tr>
      <tr>
        <th scope="row">得点</th>
        <td>
          {#each view.players as player (player.playerId)}
            <span>{player.playerId}: {player.score ?? "—"}</span>
          {/each}
          {#if view.players.length === 0}—{/if}
        </td>
      </tr>
      <tr><th scope="row">勝敗</th><td>{view.phase === "ended" ? "終了" : "進行中"}</td></tr>
    </tbody>
  </table>
</section>
