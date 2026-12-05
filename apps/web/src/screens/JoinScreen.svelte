<script lang="ts">
  import type { GameView } from "@morse/application";
  import { onMount } from "svelte";

  import { connectRealClient } from "../bootstrap/real-client.js";

  let { roomCode }: { roomCode: string } = $props();

  let view = $state<GameView | null>(null);
  let bundle = $state<Awaited<ReturnType<typeof connectRealClient>> | null>(null);
  let name = $state("");
  let error = $state<string | null>(null);
  let joining = $state(false);
  let joined = $state(false);
  let pressed = $state(false);
  let notes = $state<{ durationMs: number; startMs: number }[]>([]);
  let pressStart = 0;
  let submitError = $state<string | null>(null);
  let anchor = 0;
  let anchorRound: string | null = null;
  let stop: (() => void) | null = null;

  const self = $derived(
    view?.players.find((player) => player.playerId === view?.selfPlayerId) ?? null
  );
  const ended = $derived(view?.phase === "ended");
  const reason = $derived(bundle?.endReason() ?? null);
  const sameName = $derived(
    view
      ? view.players.filter((player) => player.displayName === self?.displayName)
          .length > 1
      : false
  );
  const score = $derived(self?.score ?? null);
  const submission = $derived(self?.submission ?? "idle");

  onMount(() => () => {
    stop?.();
    bundle?.controller.dispose();
  });

  async function join() {
    const trimmed = name.trim();
    if (trimmed.length === 0) {
      error = "名前を入力してください";
      return;
    }
    joining = true;
    error = null;
    try {
      const connected = await connectRealClient({
        origin: window.location.origin,
        role: "participant",
        roomCode,
      });
      const result = await connected.joinAs(trimmed);
      if (!result.ok) {
        connected.controller.dispose();
        error =
          result.error === "INVALID_NAME"
            ? "使えない名前です（1〜12文字、制御文字は不可）"
            : "参加できませんでした。もう一度お試しください";
        return;
      }
      bundle = connected;
      view = connected.view();
      stop = connected.controller.subscribe(() => {
        view = connected.view();
      });
      joined = true;
    } catch {
      error = "サーバーへ接続できません";
    } finally {
      joining = false;
    }
  }

  function down(event: PointerEvent) {
    event.preventDefault();
    if (!bundle || !joined) {
      return;
    }
    pressed = true;
    pressStart = performance.now();
  }

  function up(event: PointerEvent) {
    event.preventDefault();
    if (!pressed || !bundle) {
      return;
    }
    pressed = false;
    const now = performance.now();
    if (anchorRound !== view?.roundId) {
      anchorRound = view?.roundId ?? null;
      anchor = pressStart;
      notes = [];
    }
    notes = [
      ...notes,
      { durationMs: now - pressStart, startMs: pressStart - anchor },
    ];
    void bundle.controller.submitReal(0, notes).then((result) => {
      submitError = result.ok ? null : result.error;
    });
  }

  function nameOf(player: { displayName: string | null; playerId: string }) {
    const label = player.displayName ?? player.playerId;
    const duplicates = (view?.players ?? []).filter(
      (candidate) => candidate.displayName === player.displayName
    );
    return duplicates.length > 1
      ? `${label}（${player.playerId.slice(-4)}）`
      : label;
  }
</script>

<svelte:head><title>参加 | MorseRhythm</title></svelte:head>

<main class="screen">
  <header>
    <p class="brand">MorseRhythm</p>
    <p class="room">部屋 {roomCode}</p>
  </header>

  {#if !joined}
    <section class="join">
      <label for="name">なまえ</label>
      <input
        autocomplete="nickname"
        bind:value={name}
        disabled={joining}
        id="name"
        maxlength="12"
        placeholder="なまえ"
        type="text"
      />
      <button disabled={joining || name.trim().length === 0} onclick={join} type="button">
        {joining ? "参加中…" : "参加する"}
      </button>
      {#if error}<p class="error">{error}</p>{/if}
      <p class="hint">名前を入れるだけで参加できます。</p>
    </section>
  {:else}
    <section class="play">
      {#if ended}
        <div class="ended">
          <p class="big">{view?.boss.hp === 0 ? "勝利！" : "20問終了"}</p>
          <p>{score === null ? "" : `あなたの得点 ${score}点`}</p>
          <p>{reason === "host_disconnected" ? "ホストが切断されました" : "戦闘が終了しました"}</p>
          <p class="hint">もう一度遊ぶには新しい部屋に参加してください。</p>
        </div>
      {:else}
        <p class="reading">{view?.round?.example?.reading ?? "お題を待っています"}</p>
        <p class="morse">
          {#if view?.round?.example}
            {view.round.example.notes.map((note) => (note.durationUnits >= 3 ? "-" : ".")).join("")}
          {/if}
        </p>
        <div class="rhythm" aria-label="正解リズム">
          {#each view?.round?.example?.notes ?? [] as note}
            <span
              class="dot"
              style={`left:${(note.startUnits / Math.max(view?.round?.example?.frameUnits ?? 1, 1)) * 100}%`}
            ></span>
          {/each}
        </div>
        <button
          aria-pressed={pressed}
          class="press"
          class:pressed
          onpointercancel={up}
          onpointerdown={down}
          onpointerup={up}
          type="button"
        >
          <span>{pressed ? "●" : "押す"}</span>
        </button>
        <div class="stats">
          <span>得点 {score ?? "—"}点</span>
          <span>入力 {notes.length}音</span>
          <span>{submitError ? `送信失敗 ${submitError}` : submission === "pending" ? "送信済み" : submission === "submitted" ? "採点待ち" : submission === "excluded" ? "今回は対象外" : "入力できます"}</span>
        </div>
        <p class="players">
          {#each view?.players ?? [] as player (player.playerId)}
            <span class:me={player.playerId === view?.selfPlayerId}>{nameOf(player)}</span>
          {/each}
        </p>
        {#if sameName}<p class="hint">同じ名前の人がいます。末尾の4文字で見分けてください。</p>{/if}
      {/if}
    </section>
  {/if}
</main>

<style>
  :global(html, body, #app) {
    height: 100%;
    margin: 0;
    overflow: hidden;
  }
  .screen {
    box-sizing: border-box;
    height: 100dvh;
    width: min(100vw, 480px);
    margin: 0 auto;
    padding: 3vh 5vw;
    display: flex;
    flex-direction: column;
    gap: 2vh;
    background: #fafaf9;
    color: #1c1917;
    font-family: system-ui, sans-serif;
    overflow: hidden;
  }
  header { display: flex; justify-content: space-between; align-items: baseline; }
  .brand { margin: 0; font-weight: 700; font-size: 1.4rem; }
  .room { margin: 0; font-size: 0.95rem; color: #57534e; }
  .join { flex: 1; display: flex; flex-direction: column; justify-content: center; gap: 1.2rem; }
  label { font-size: 1.1rem; font-weight: 600; }
  input {
    font-size: 1.6rem;
    padding: 0.8rem 1rem;
    border: 2px solid #a8a29e;
    border-radius: 0.8rem;
    width: 100%;
    box-sizing: border-box;
  }
  button {
    font-size: 1.5rem;
    font-weight: 700;
    padding: 1rem;
    border: 0;
    border-radius: 0.9rem;
    background: #2563eb;
    color: #fff;
    min-height: 3.4rem;
  }
  button:disabled { background: #a8a29e; }
  .play { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 1.2vh; }
  .reading { margin: 0; font-size: 2rem; font-weight: 700; min-height: 2.4rem; }
  .morse { margin: 0; font-size: 1.6rem; letter-spacing: 0.2em; min-height: 2rem; }
  .rhythm { position: relative; height: 3vh; background: #e7e5e4; border-radius: 1rem; }
  .dot { position: absolute; top: 0.8vh; width: 1.4vh; height: 1.4vh; border-radius: 50%; background: #2563eb; }
  .press {
    flex: 1;
    min-height: 40vh;
    border-radius: 1.5rem;
    background: #e0e7ff;
    color: #1e3a8a;
    font-size: 2.2rem;
    touch-action: none;
    user-select: none;
    transition: background 80ms;
  }
  .press.pressed { background: #2563eb; color: #fff; }
  .stats { display: flex; justify-content: space-between; font-size: 1rem; }
  .players { margin: 0; display: flex; flex-wrap: wrap; gap: 0.5rem; font-size: 0.95rem; }
  .players span { background: #f5f5f4; border-radius: 1rem; padding: 0.2rem 0.6rem; }
  .players .me { background: #dbeafe; font-weight: 700; }
  .error { color: #b91c1c; margin: 0; }
  .hint { color: #57534e; font-size: 0.9rem; margin: 0; }
  .ended { flex: 1; display: flex; flex-direction: column; justify-content: center; gap: 1rem; text-align: center; }
  .big { font-size: 2.4rem; font-weight: 800; margin: 0; }
</style>
