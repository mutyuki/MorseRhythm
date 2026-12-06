<script lang="ts">
  import type { GameView } from "@morse/application";
  import { onMount } from "svelte";

  import { connectRealClient } from "../bootstrap/real-client.js";
  import PlayerShape from "../ui/PlayerShape.svelte";
  import {
    canPress,
    resultText,
    waitReasonOf,
    waitText,
  } from "./phone-state.js";

  let { roomCode }: { roomCode: string } = $props();

  const shapes = ["square", "triangle", "circle"] as const;

  let view = $state<GameView | null>(null);
  let bundle = $state<Awaited<ReturnType<typeof connectRealClient>> | null>(null);
  let name = $state("");
  let shape = $state<(typeof shapes)[number]>("square");
  let coreShape = $state<(typeof shapes)[number]>("circle");
  const shapeNames = { square: "四角", triangle: "三角", circle: "丸" };
  let error = $state<string | null>(null);
  let joining = $state(false);
  let joined = $state(false);
  let pressed = $state(false);
  let notes = $state<{ durationMs: number; startMs: number }[]>([]);
  let pressStart = 0;
  let stop: (() => void) | null = null;
  let stopEffects: (() => void) | null = null;
  let hostDisconnected = $state(false);
  let scoreOverlay = $state(false);
  let lastScore = $state<number | null>(null);
  let submitError = $state<string | null>(null);
  let submitted = $state(false);
  let currentRound = "";
  let scheduledTimerRound = "";
  let submittedNotesLen = 0;
  let flushedCollectRound = "";
  let scoredRound = "";
  let activePointer: number | null = null;
  let w1Timer: ReturnType<typeof setTimeout> | null = null;
  let scoreTimer: ReturnType<typeof setTimeout> | null = null;

  const self = $derived(
    view?.players.find((player) => player.playerId === view?.selfPlayerId) ?? null
  );
  const reason = $derived(view ? waitReasonOf(view, hostDisconnected) : "wait");
  const pressable = $derived(view ? canPress(view) : false);

  onMount(() => {
    const leave = () => bundle?.controller.dispose();
    const visibility = () => { if (document.hidden) cancel(); };
    window.addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", visibility);
    return () => {
    window.removeEventListener("pagehide", leave);
    document.removeEventListener("visibilitychange", visibility);
    if (w1Timer) {
      clearTimeout(w1Timer);
    }
    if (scoreTimer) {
      clearTimeout(scoreTimer);
    }
    stop?.();
    stopEffects?.();
    bundle?.controller.dispose();
    };
  });

  $effect(() => {
    if (view?.phase === "collect" && !submitted && (notes.length > 0 || pressed)) {
      const collectKey = `${view.battleId}:${view.roundId}`;
      if (flushedCollectRound !== collectKey) {
        flushedCollectRound = collectKey;
        finishAtDeadline();
      }
    }
    if (!bundle || !view || view.phase !== "perform" || !view.round) {
      if (w1Timer) {
        clearTimeout(w1Timer);
        w1Timer = null;
      }
      return;
    }
    const roundKey = `${view.battleId}:${view.roundId}`;
    if (roundKey !== currentRound) {
      currentRound = roundKey;
      scheduledTimerRound = "";
      submittedNotesLen = 0;
      notes = [];
      pressed = false;
      submitted = false;
      submitError = null;
    }
    if (scheduledTimerRound === roundKey) {
      return;
    }
    scheduledTimerRound = roundKey;
    const start = bundle.inputStartClientMs();
    const window = view.round.inputWindow;
    const startAt = start ?? performance.timeOrigin + performance.now();
    const wait = Math.max(
      0,
      startAt +
        (window.endsAtServerMonoMs - window.startsAtServerMonoMs) -
        (performance.timeOrigin + performance.now())
    );
    w1Timer = setTimeout(() => {
      w1Timer = null;
      finishAtDeadline();
    }, wait);
  });

  $effect(() => {
    const current = view;
    if (!current || !bundle) {
      return;
    }
    const scoreKey = `${current.battleId}:${current.roundId}`;
    if (current.phase === "resolve" && self?.score != null && scoredRound !== scoreKey) {
      scoredRound = scoreKey;
      lastScore = self?.score ?? null;
      scoreOverlay = true;
      if (scoreTimer) {
        clearTimeout(scoreTimer);
      }
      scoreTimer = setTimeout(() => {
        scoreOverlay = false;
      }, 1600);
    }
  });

  async function join() {
    if (joining || joined) return;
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
      const result = await connected.joinAs(trimmed, shape, coreShape);
      if (!result.ok) {
        connected.controller.dispose();
        if (result.error === "INVALID_NAME") {
          error = "使えない名前です（1〜12文字、制御文字は不可）";
        } else if (result.error === "INVALID_AVATAR") {
          error = "図形を選び直してください";
        } else if (result.error === "ROOM_NOT_FOUND") {
          error = "部屋が見つかりません。QRを読み直してください";
        } else if (result.error === "ROOM_FULL") {
          error = "この部屋は満員です";
        } else {
          error = "参加できませんでした。もう一度お試しください";
        }
        return;
      }
      bundle = connected;
      view = connected.view();
      stop = connected.controller.subscribe(() => {
        view = connected.view();
      });
      stopEffects = connected.subscribeEffects((event) => {
        if (event.type === "battle_ended") {
          hostDisconnected = event.reason === "host_disconnected";
        }
      });
      joined = true;
    } catch {
      error = "サーバーへ接続できません";
    } finally {
      joining = false;
    }
  }

  async function reconnect() {
    if (joining) return;
    if (w1Timer) {
      clearTimeout(w1Timer);
      w1Timer = null;
    }
    stop?.();
    stop = null;
    stopEffects?.();
    stopEffects = null;
    bundle?.controller.dispose();
    bundle = null;
    view = null;
    hostDisconnected = false;
    scoreOverlay = false;
    submitError = null;
    pressed = false;
    activePointer = null;
    notes = [];
    submitted = false;
    scheduledTimerRound = "";
    submittedNotesLen = 0;
    joined = false;
    await join();
  }

  function noteOf(startMs: number, endMs: number) {
    const base = bundle?.inputStartClientMs() ?? startMs;
    return {
      durationMs: Math.max(1, endMs - startMs),
      startMs: Math.max(-400, startMs - base),
    };
  }

  function submit() {
    if (!bundle || notes.length === 0 || submitted) {
      return;
    }
    submitted = true;
    const sentNotes = notes;
    void bundle.controller.submitReal(0, sentNotes).then((result) => {
      submitted = false;
      submitError = result.ok ? null : result.error;
      if (result.ok) {
        submittedNotesLen = Math.max(submittedNotesLen, sentNotes.length);
      }
      if (result.ok && sentNotes !== notes && pressable) submit();
    });
  }

  function down(event: PointerEvent) {
    if (!pressable || pressed || !event.isPrimary) {
      return;
    }
    event.preventDefault();
    activePointer = event.pointerId;
    try {
      (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    } catch {}
    pressed = true;
    pressStart = performance.timeOrigin + performance.now();
  }

  function up(event?: PointerEvent) {
    if (event && event.pointerId !== activePointer) return;
    if (!pressed) {
      return;
    }
    pressed = false;
    activePointer = null;
    event?.preventDefault();
    const base = bundle?.inputStartClientMs() ?? pressStart;
    const inputWindow = view?.round?.inputWindow;
    const deadline = inputWindow ? base + inputWindow.endsAtServerMonoMs - inputWindow.startsAtServerMonoMs : Number.POSITIVE_INFINITY;
    notes = [...notes, noteOf(pressStart, Math.min(performance.timeOrigin + performance.now(), deadline))];
    submit();
  }

  function cancel() {
    pressed = false;
    activePointer = null;
  }

  function finishAtDeadline() {
    let addedHeld = false;
    if (pressed) {
      pressed = false;
      activePointer = null;
      addedHeld = true;
      notes = [
        ...notes,
        noteOf(pressStart, (bundle?.inputStartClientMs() ?? pressStart) + (view?.round ? view.round.inputWindow.endsAtServerMonoMs - view.round.inputWindow.startsAtServerMonoMs : 0)),
      ];
    }
    if (addedHeld || notes.length > submittedNotesLen) {
      submit();
    }
  }
</script>

<svelte:head><title>参加 | MorseRhythm</title></svelte:head>

<main
  class="phone"
>
  {#if !joined}
    <form class="register" onsubmit={(e) => { e.preventDefault(); void join(); }}>
      <h1>MorseRhythm</h1>
      <label class="outline" for="name">ニックネーム</label>
      <input
        autocomplete="nickname"
        bind:value={name}
        disabled={joining}
        id="name"
        maxlength="12"
        placeholder="なまえ"
        type="text"
      />
      <p class="shape-label">外側の図形</p>
      <div class="shapes" role="radiogroup" aria-label="外側の図形">
        {#each shapes as candidate (candidate)}
          <button
            aria-checked={shape === candidate}
            aria-label={`外側 ${shapeNames[candidate]}`}
            class:selected={shape === candidate}
            disabled={joining}
            onclick={() => (shape = candidate)}
            role="radio"
            type="button"
          >
            <PlayerShape shape={candidate} {coreShape} />
          </button>
        {/each}
      </div>
      <p class="shape-label">中央の図形</p>
      <div class="shapes" role="radiogroup" aria-label="中央の図形">
        {#each shapes as candidate (candidate)}
          <button aria-checked={coreShape === candidate} aria-label={`中央 ${shapeNames[candidate]}`} class:selected={coreShape === candidate} disabled={joining} onclick={() => (coreShape = candidate)} role="radio" type="button">
            <PlayerShape {shape} coreShape={candidate} />
          </button>
        {/each}
      </div>
      <button
        class="join"
        disabled={joining || name.trim().length === 0}
        type="submit"
      >
        {joining ? "参加中…" : "参加"}
      </button>
      {#if error}<p class="error">{error}</p>{/if}
    </form>
  {:else}
    <section class="play">
      {#if pressable && !scoreOverlay}
        <button type="button" class:pressed class="press-face" onpointerdown={down} onpointerup={up} onpointercancel={cancel} onlostpointercapture={cancel} onblur={cancel}><span>押す</span></button>
      {:else if scoreOverlay}
        <p class="score">{lastScore ?? "—"}</p>
      {:else}
        <div class="wait">
          {#if reason === "ended"}
            <p class="big">{resultText(view ?? ({} as GameView))}</p>
            <p>{self?.totalScore ?? 0}点</p>
          {:else}
            <p class="big">{waitText(reason)}</p>
            {#if reason === "reconnecting"}
              <button class="reconnect" disabled={joining} onclick={reconnect} type="button">
                再接続
              </button>
            {/if}
          {/if}
        </div>
      {/if}
      {#if submitError}<p class="error">送信できません（{submitError}）</p>{/if}
    </section>
  {/if}
</main>

<style>
  :global(html, body, #app) {
    height: 100%;
    margin: 0;
    overflow: hidden;
    background: var(--mr-bg);
  }
  .phone {
    box-sizing: border-box;
    width: 100%;
    max-width: 480px;
    height: 100dvh;
    margin: 0 auto;
    padding: max(12px, env(safe-area-inset-top)) 20px max(12px, env(safe-area-inset-bottom));
    overflow-y: auto;
    background: var(--mr-bg);
    color: var(--mr-ink);
    font-family: var(--mr-font);
    font-weight: var(--mr-font-weight);
    touch-action: manipulation;
  }
  .register, .play {
    display: flex;
    flex-direction: column;
    gap: clamp(8px, 1.5dvh, 16px);
    min-height: 100%;
    margin: 0;
    padding: 0;
    border: 0;
    border-radius: 0;
    background: var(--mr-bg);
  }
  .play { display: grid; place-items: center; }
  .register {
    width: 100%;
    align-items: center;
    overflow-y: auto;
    user-select: auto;
    -webkit-user-select: auto;
  }
  .register > * { flex-shrink: 0; }
  .shape-label { margin: 0; font-size: 20px; }
  h1 { margin: 0 0 1vh; font-size: 1.6rem; }
  .outline {
    font-size: 28px;
    color: var(--mr-bg);
    text-shadow:
      1px 0 var(--mr-ink), -1px 0 var(--mr-ink), 0 1px var(--mr-ink),
      0 -1px var(--mr-ink);
  }
  input {
    box-sizing: border-box;
    width: min(330px, 100%);
    height: 64px;
    border: 2px solid var(--mr-ink);
    border-radius: 0;
    background: var(--mr-ink);
    color: var(--mr-bg);
    font: inherit;
    font-size: 24px;
    padding: 0 16px;
    user-select: text;
    -webkit-user-select: text;
  }
  .shapes { display: flex; gap: 16px; justify-content: center; }
  .shapes button {
    width: 72px;
    height: 72px;
    display: grid;
    place-items: center;
    border: 3px solid transparent;
    background: transparent;
    border-radius: 8px;
    padding: 0;
    box-sizing: border-box;
    cursor: pointer;
  }
  .shapes button.selected { border-color: var(--mr-ink); }
  .join {
    width: 200px;
    height: 72px;
    border: 4px solid var(--mr-enemy);
    border-radius: 20px;
    background: transparent;
    color: var(--mr-ink);
    font: inherit;
    font-size: 32px;
  }
  .join:disabled { opacity: 0.4; }
  .error { margin: 0; color: var(--mr-judge-miss); font-size: 16px; }
  .play { height: 100%; display: grid; place-items: center; position: relative; }
  .press-face {
    position: relative;
    border: 0;
    color: var(--mr-ink);
    font: inherit;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
    width: min(88vw, 46vh);
    height: min(88vw, 46vh);
    min-height: 40vh;
    background: var(--mr-enemy);
    display: grid;
    place-items: center;
    font-size: 40px;
  }
  .press-face.pressed::after {
    content: "";
    position: absolute;
    inset: 0;
    background: rgba(255, 255, 255, 0.2);
  }
  .wait {
    width: min(62vw, 34vh);
    height: min(62vw, 34vh);
    background: var(--mr-wait);
    color: var(--mr-ink);
    display: grid;
    place-items: center;
    align-content: center;
    gap: 12px;
    text-align: center;
    padding: 12px;
    box-sizing: border-box;
  }
  .wait p { margin: 0; }
  .reconnect {
    padding: 10px 24px;
    border: 3px solid var(--mr-ink);
    border-radius: 12px;
    background: var(--mr-bg);
    color: var(--mr-ink);
    font: inherit;
    font-size: 20px;
    cursor: pointer;
  }
  .reconnect:disabled { opacity: 0.4; }
  .wait .big {
    font-size: 2rem;
    text-shadow:
      1px 0 var(--mr-bg), -1px 0 var(--mr-bg), 0 1px var(--mr-bg),
      0 -1px var(--mr-bg);
  }
  .score { margin: 0; font-size: 96px; color: var(--mr-ink); }
</style>
