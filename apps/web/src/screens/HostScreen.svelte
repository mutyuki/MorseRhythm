<script lang="ts">
  import type { GameView } from "@morse/application";
  import { DEFAULT_BATTLE_CONFIG } from "@morse/content";
  import { onMount } from "svelte";

  import { connectRealClient } from "../bootstrap/real-client.js";
  import { serverOrigin } from "../bootstrap/server-config.js";
  import JoinQr from "./JoinQr.svelte";

  const joinOrigin =
    (import.meta.env as { readonly VITE_JOIN_ORIGIN?: string })
      .VITE_JOIN_ORIGIN ?? window.location.origin;

  let view = $state<GameView | null>(null);
  let error = $state<string | null>(null);
  let audioEnabled = $state(false);
  let controller = $state<Awaited<
    ReturnType<typeof connectRealClient>
  >["controller"] | null>(null);
  let stop: (() => void) | null = null;

  const maxPlayers = DEFAULT_BATTLE_CONFIG.maxPlayers;
  const localOnly = /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/u.test(joinOrigin);
  const joinUrl = $derived(
    view?.roomCode ? `${joinOrigin}/join/${view.roomCode}` : ""
  );

  onMount(() => {
    let disposed = false;
    void (async () => {
      try {
        const bundle = await connectRealClient({
          origin: window.location.origin,
          role: "host",
        });
        if (disposed) {
          bundle.controller.dispose();
          return;
        }
        controller = bundle.controller;
        stop = bundle.controller.subscribe(() => {
          view = bundle.view();
        });
        view = bundle.view();
      } catch {
        error = "サーバーへ接続できません";
      }
    })();
    return () => {
      disposed = true;
      stop?.();
      controller?.dispose();
    };
  });

  const players = $derived<GameView["players"]>(view ? view.players : []);
  const audioReady = $derived(audioEnabled);
  const startReason = $derived(
    players.length === 0
      ? "参加者がいません"
      : !audioReady
        ? "音声を有効化してください"
        : view?.phase !== "lobby"
          ? "開始済み"
          : null
  );
  const latestScores = $derived(
    players.map((player) => `${player.displayName ?? player.playerId}: ${player.score ?? "—"}`).join(" / ")
  );

  function nameOf(player: GameView["players"][number]) {
    const name = player.displayName ?? player.playerId;
    const same = players.filter((candidate) => candidate.displayName === player.displayName);
    return same.length > 1 ? `${name}（${player.playerId.slice(-4)}）` : name;
  }

  async function enableAudio() {
    const result = await controller?.enableAudio();
    if (result?.ok) {
      audioEnabled = true;
    }
  }
</script>

<svelte:head>
  <title>MorseRhythm</title>
</svelte:head>

<div class="stage" data-server={serverOrigin}>
  <header class="top">
    <h1>MorseRhythm</h1>
    <p class="room">部屋コード <strong>{view?.roomCode ?? "—"}</strong></p>
  </header>

  {#if error}
    <p class="error">{error}</p>
  {:else}
    <main class="grid">
      <section class="join-panel">
        {#if joinUrl}
          <JoinQr value={joinUrl} />
          <p class="join-url">{joinUrl}</p>
          {#if localOnly}
            <p class="warn">localhostのためスマホから開けません。VITE_JOIN_ORIGINをLAN IPへ設定してください。</p>
          {/if}
        {:else}
          <p>部屋を作成しています…</p>
        {/if}
        <p class="count">参加者 {players.length} / {maxPlayers}</p>
        <ul class="players">
          {#each players as player (player.playerId)}
            <li>{nameOf(player)}</li>
          {/each}
        </ul>
      </section>

      <section class="battle">
        <div class="hp">
          <span>敵HP</span>
          <strong>{view?.boss.hp ?? 0}</strong>
          <span>/ {view?.boss.maxHp ?? 0}</span>
        </div>
        <p class="round">ラウンド {view?.round?.completedRounds ?? 0} / {view?.round?.maxRounds ?? 20}</p>
        <p class="phase">{view?.phase ?? "lobby"}</p>
        {#if view?.round?.example}
          <p class="reading">{view.round.example.reading}</p>
          <p class="morse">{view.round.example.notes.map((note) => (note.durationUnits >= 3 ? "-" : ".")).join("")}</p>
          <div class="rhythm" aria-label="正解リズム">
            {#each view.round.example.notes as note}
              <span class="dot" style={`left:${(note.startUnits / Math.max(view.round.example.frameUnits, 1)) * 100}%`}></span>
            {/each}
          </div>
        {/if}
        <p class="scores">{latestScores || "—"}</p>
        {#if view?.phase === "ended"}
          <p class="result">戦闘終了</p>
        {/if}
      </section>

      <section class="actions">
        <button disabled={audioEnabled} onclick={enableAudio} type="button">音声を有効化</button>
        <button disabled={startReason !== null} onclick={() => controller?.start()} type="button">戦闘を開始</button>
        {#if startReason}<p class="reason">{startReason}</p>{/if}
      </section>
    </main>
  {/if}
</div>

<style>
  :global(html, body, #app) {
    height: 100%;
    margin: 0;
    overflow: hidden;
  }
  .stage {
    box-sizing: border-box;
    width: min(100vw, calc(100dvh * 16 / 9));
    height: min(100dvh, calc(100vw * 9 / 16));
    margin: 0 auto;
    padding: 2cqw 3cqw;
    display: flex;
    flex-direction: column;
    gap: 1.5cqw;
    background: #fafaf9;
    color: #1c1917;
    font-family: system-ui, sans-serif;
    container-type: size;
  }
  .top { display: flex; align-items: baseline; justify-content: space-between; }
  h1 { margin: 0; font-size: 4cqw; }
  .room { margin: 0; font-size: 2.4cqw; }
  .grid {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: 1fr 1.4fr;
    grid-template-rows: 1fr auto;
    gap: 2cqw;
  }
  .join-panel, .battle { border: 1px solid #d6d3d1; border-radius: 2cqw; padding: 1.8cqw; overflow: hidden; }
  .join-panel { display: flex; flex-direction: column; gap: 1cqw; }
  :global(.qr svg) { width: 24cqw; height: 24cqw; display: block; margin: 0 auto; }
  .join-url { margin: 0; font-size: 1.3cqw; overflow-wrap: anywhere; }
  .warn { margin: 0; color: #b45309; font-size: 1.2cqw; }
  .count, .players { margin: 0; font-size: 1.6cqw; }
  .players { list-style: none; padding: 0; display: grid; gap: 0.4cqw; }
  .hp { display: flex; gap: 1cqw; align-items: baseline; font-size: 2cqw; }
  .hp strong { font-size: 4cqw; }
  .round, .phase, .scores, .reading, .morse { margin: 0.6cqw 0; font-size: 1.8cqw; }
  .reading { font-size: 3cqw; }
  .rhythm { position: relative; height: 3cqw; background: #e7e5e4; border-radius: 1cqw; }
  .dot { position: absolute; top: 0.8cqw; width: 1.4cqw; height: 1.4cqw; border-radius: 50%; background: #2563eb; }
  .actions { grid-column: 1 / -1; display: flex; gap: 2cqw; align-items: center; }
  button { font-size: 2cqw; padding: 0.8cqw 2cqw; }
  .reason { margin: 0; color: #92400e; font-size: 1.6cqw; }
  .error { font-size: 2cqw; }
  .result { font-size: 3cqw; font-weight: 700; }
</style>
