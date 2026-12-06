<script lang="ts">
  import type { GameView } from "@morse/application";
  import { onMount } from "svelte";

  import { connectRealClient } from "../bootstrap/real-client.js";
  import PlayerShape from "../ui/PlayerShape.svelte";
  import {
    canPreArm,
    canPress,
    isInAppBrowser,
    resultText,
    waitReasonOf,
    waitSubtext,
    waitText,
  } from "./phone-state.js";

  let { roomCode }: { roomCode: string } = $props();

  const shapes = ["square", "triangle", "circle"] as const;
  type Shape = (typeof shapes)[number];
  const shapeNames = { square: "四角", triangle: "三角", circle: "丸" };
  const PROFILE_STORAGE_KEY = "morse-rhythm:phone-profile:v1";

  function isShape(value: unknown): value is Shape {
    return typeof value === "string" && (shapes as readonly string[]).includes(value);
  }

  function loadProfile(): { coreShape: Shape; name: string; shape: Shape } {
    try {
      const raw = globalThis.localStorage?.getItem(PROFILE_STORAGE_KEY);
      if (!raw) {
        return { coreShape: "circle", name: "", shape: "square" };
      }
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      return {
        coreShape: isShape(parsed.coreShape) ? parsed.coreShape : "circle",
        name: typeof parsed.name === "string" ? parsed.name.slice(0, 12) : "",
        shape: isShape(parsed.shape) ? parsed.shape : "square",
      };
    } catch {
      return { coreShape: "circle", name: "", shape: "square" };
    }
  }

  function saveProfile(nextName: string, nextShape: Shape, nextCoreShape: Shape) {
    try {
      globalThis.localStorage?.setItem(
        PROFILE_STORAGE_KEY,
        JSON.stringify({
          coreShape: nextCoreShape,
          name: nextName,
          shape: nextShape,
        })
      );
    } catch {}
  }

  const initialProfile = loadProfile();

  let view = $state<GameView | null>(null);
  let bundle = $state<Awaited<ReturnType<typeof connectRealClient>> | null>(null);
  let name = $state(initialProfile.name);
  let shape = $state<Shape>(initialProfile.shape);
  let coreShape = $state<Shape>(initialProfile.coreShape);
  let error = $state<string | null>(null);
  let joining = $state(false);
  let joined = $state(false);
  let pressed = $state(false);
  let holdKind = $state<"dot" | "dash">("dot");
  let notes = $state<{ durationMs: number; startMs: number }[]>([]);
  let pressStart = 0;
  let stop: (() => void) | null = null;
  let stopEffects: (() => void) | null = null;
  let hostDisconnected = $state(false);
  let scoreOverlay = $state(false);
  let lastScore = $state<number | null>(null);
  let submitError = $state<string | null>(null);
  let submitted = $state(false);
  let preArmedRound = $state<string | null>(null);
  let inAppBrowser = $state(false);
  let inAppWarningDismissed = $state(false);
  let clockReadyTick = $state(0);
  let currentRound = "";
  let scheduledTimerRound = "";
  let scheduledPreArmRound = "";
  let submittedNotesLen = 0;
  let attemptedNotesLen = 0;
  let flushedCollectRound = "";
  let activePointer: number | null = null;
  let keyboardPressed = false;
  let w1Timer: ReturnType<typeof setTimeout> | null = null;
  let preArmTimer: ReturnType<typeof setTimeout> | null = null;
  let holdTimer: ReturnType<typeof setTimeout> | null = null;
  let scoreTimer: ReturnType<typeof setTimeout> | null = null;
  let wakeLock: WakeLockSentinel | null = null;

  const self = $derived(
    view?.players.find((player) => player.playerId === view?.selfPlayerId) ?? null
  );
  const reason = $derived(
    view ? waitReasonOf(view, hostDisconnected) : "reconnecting"
  );
  const subtext = $derived(waitSubtext(view, reason));
  const roundKey = $derived(
    view?.battleId && view?.roundId ? `${view.battleId}:${view.roundId}` : ""
  );
  const pressable = $derived(
    view
      ? canPress(view) || (canPreArm(view) && preArmedRound === roundKey)
      : false
  );
  const dashThresholdMs = $derived(
    2 * (60_000 / (view?.round?.bpm ?? 120) / 4)
  );

  async function acquireWakeLock() {
    if (
      typeof navigator === "undefined" ||
      !("wakeLock" in navigator) ||
      wakeLock ||
      !joined
    ) {
      return;
    }
    try {
      const sentinel = await navigator.wakeLock.request("screen");
      if (!joined) {
        await sentinel.release().catch(() => {});
        return;
      }
      wakeLock = sentinel;
      sentinel.addEventListener("release", () => {
        if (wakeLock === sentinel) {
          wakeLock = null;
        }
      });
    } catch {}
  }

  function releaseWakeLock() {
    const current = wakeLock;
    wakeLock = null;
    if (current) {
      void current.release().catch(() => {});
    }
  }

  function clearScoreOverlay() {
    scoreOverlay = false;
    if (scoreTimer) {
      clearTimeout(scoreTimer);
      scoreTimer = null;
    }
  }

  function clearPreArmTimer() {
    if (preArmTimer) {
      clearTimeout(preArmTimer);
      preArmTimer = null;
    }
  }

  function clearHoldTimer() {
    if (holdTimer) {
      clearTimeout(holdTimer);
      holdTimer = null;
    }
  }

  function clearTimers() {
    if (w1Timer) {
      clearTimeout(w1Timer);
      w1Timer = null;
    }
    clearPreArmTimer();
    clearHoldTimer();
    if (scoreTimer) {
      clearTimeout(scoreTimer);
      scoreTimer = null;
    }
  }

  function resetPlayState() {
    hostDisconnected = false;
    scoreOverlay = false;
    lastScore = null;
    submitError = null;
    pressed = false;
    holdKind = "dot";
    activePointer = null;
    keyboardPressed = false;
    notes = [];
    submitted = false;
    preArmedRound = null;
    currentRound = "";
    scheduledTimerRound = "";
    scheduledPreArmRound = "";
    submittedNotesLen = 0;
    attemptedNotesLen = 0;
    flushedCollectRound = "";
  }

  onMount(() => {
    if (typeof navigator !== "undefined" && isInAppBrowser(navigator.userAgent)) {
      inAppBrowser = true;
    }
    const leave = () => {
      releaseWakeLock();
      bundle?.controller.dispose();
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted && joined) {
        void reconnect();
      }
    };
    const visibility = () => {
      if (document.hidden) {
        cancel();
      } else if (joined) {
        void acquireWakeLock();
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== "Space" || event.repeat) {
        return;
      }
      if (!joined || !pressable || scoreOverlay || pressed) {
        return;
      }
      event.preventDefault();
      keyboardPressed = true;
      startPress();
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code !== "Space" || !keyboardPressed) {
        return;
      }
      event.preventDefault();
      keyboardPressed = false;
      releasePress();
    };
    const onBlur = () => {
      cancel();
    };
    window.addEventListener("pagehide", leave);
    window.addEventListener("pageshow", onPageShow);
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("pageshow", onPageShow);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      releaseWakeLock();
      clearTimers();
      stop?.();
      stopEffects?.();
      bundle?.controller.dispose();
    };
  });

  $effect(() => {
    saveProfile(name, shape, coreShape);
  });

  $effect(() => {
    if (view && view.phase !== "ended" && hostDisconnected) {
      hostDisconnected = false;
    }
  });

  $effect(() => {
    if (
      view &&
      (view.phase === "count_in" ||
        view.phase === "example" ||
        view.phase === "perform") &&
      roundKey !== "" &&
      roundKey !== currentRound
    ) {
      currentRound = roundKey;
      scheduledTimerRound = "";
      scheduledPreArmRound = "";
      submittedNotesLen = 0;
      attemptedNotesLen = 0;
      notes = [];
      pressed = false;
      holdKind = "dot";
      clearHoldTimer();
      activePointer = null;
      keyboardPressed = false;
      submitted = false;
      submitError = null;
      preArmedRound = null;
      clearPreArmTimer();
    }
  });

  $effect(() => {
    void clockReadyTick;
    if (bundle && view && canPreArm(view) && roundKey !== "") {
      if (
        bundle.diagnostics().clockOffsetMs !== null &&
        preArmedRound !== roundKey &&
        scheduledPreArmRound !== roundKey
      ) {
        const inputStart = bundle.inputStartClientMs();
        if (inputStart !== null) {
          scheduledPreArmRound = roundKey;
          const targetRound = roundKey;
          const clientNow = performance.timeOrigin + performance.now();
          const delay = Math.max(0, inputStart - 300 - clientNow);
          clearPreArmTimer();
          preArmTimer = setTimeout(() => {
            preArmTimer = null;
            if (
              view &&
              canPreArm(view) &&
              `${view.battleId}:${view.roundId}` === targetRound
            ) {
              clearScoreOverlay();
              preArmedRound = targetRound;
            }
          }, delay);
        }
      }
    } else {
      clearPreArmTimer();
      scheduledPreArmRound = "";
      if (preArmedRound !== null) {
        preArmedRound = null;
      }
    }
  });

  $effect(() => {
    if (!pressable && pressed && view?.phase !== "collect") {
      cancel();
    }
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
    if (scoreOverlay) {
      clearScoreOverlay();
    }
    if (canPress(view) && !submitted && notes.length > attemptedNotesLen) {
      submit();
    }
    if (scheduledTimerRound === roundKey) {
      return;
    }
    scheduledTimerRound = roundKey;
    const start = bundle.inputStartClientMs();
    const inputWindow = view.round.inputWindow;
    const startAt = start ?? performance.timeOrigin + performance.now();
    const wait = Math.max(
      0,
      startAt +
        (inputWindow.endsAtServerMonoMs - inputWindow.startsAtServerMonoMs) -
        (performance.timeOrigin + performance.now())
    );
    w1Timer = setTimeout(() => {
      w1Timer = null;
      finishAtDeadline();
    }, wait);
  });

  async function connectAndJoin(): Promise<boolean> {
    const trimmed = name.trim();
    if (trimmed.length === 0) {
      error = "名前を入力してください";
      return false;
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
          error =
            "まだ受付が始まっていません。少し待ってからもう一度「参加」を押してください";
        } else if (result.error === "ROOM_FULL") {
          error = "この部屋は満員です";
        } else {
          error = "参加できませんでした。もう一度お試しください";
        }
        return false;
      }
      bundle = connected;
      void connected.clockReady().then(() => {
        if (bundle === connected) {
          clockReadyTick += 1;
        }
      });
      const initialView = connected.view();
      view = initialView;
      if (initialView.phase !== "ended") {
        hostDisconnected = false;
      }
      stop = connected.controller.subscribe(() => {
        const next = connected.view();
        view = next;
        if (next.phase !== "ended") {
          hostDisconnected = false;
        }
        if (next.phase === "perform") {
          clearScoreOverlay();
        }
      });
      stopEffects = connected.subscribeEffects((event) => {
        if (event.type === "battle_ended") {
          hostDisconnected = event.reason === "host_disconnected";
          return;
        }
        if (event.type === "round_resolved") {
          const selfId = connected.view().selfPlayerId ?? view?.selfPlayerId;
          const ownScore = event.result.scores.find(
            (score) => score.playerId === selfId
          );
          if (ownScore) {
            lastScore = ownScore.score;
            scoreOverlay = true;
            if (scoreTimer) {
              clearTimeout(scoreTimer);
            }
            scoreTimer = setTimeout(() => {
              scoreOverlay = false;
              scoreTimer = null;
            }, 1600);
          }
        }
      });
      joined = true;
      void acquireWakeLock();
      return true;
    } catch {
      error = "サーバーへ接続できません";
      return false;
    } finally {
      joining = false;
    }
  }

  async function join() {
    if (joining || joined) return;
    await connectAndJoin();
  }

  async function reconnect() {
    if (joining) return;
    clearTimers();
    stop?.();
    stop = null;
    stopEffects?.();
    stopEffects = null;
    bundle?.controller.dispose();
    bundle = null;
    view = null;
    resetPlayState();
    await connectAndJoin();
  }

  async function exitRoom() {
    if (joining) return;
    releaseWakeLock();
    clearTimers();
    const currentBundle = bundle;
    stop?.();
    stop = null;
    stopEffects?.();
    stopEffects = null;
    bundle = null;
    view = null;
    resetPlayState();
    joined = false;
    error = null;
    if (currentBundle) {
      try {
        const client = currentBundle.controller.participants[0]?.client;
        if (client) {
          await Promise.race([
            client.actions.leaveRoom().catch(() => {}),
            new Promise((resolve) => setTimeout(resolve, 300)),
          ]);
        }
      } catch {}
      currentBundle.controller.dispose();
    }
  }

  function noteOf(startMs: number, endMs: number) {
    const base = bundle?.inputStartClientMs() ?? startMs;
    return {
      durationMs: Math.max(1, endMs - startMs),
      startMs: Math.max(-400, startMs - base),
    };
  }

  function submit(allowCollect = false) {
    const canSend = Boolean(
      view &&
        (canPress(view) ||
          (allowCollect &&
            view.phase === "collect" &&
            view.availability.submitAttempt))
    );
    if (!bundle || !canSend || notes.length === 0 || submitted) {
      return;
    }
    submitted = true;
    const sentNotes = notes;
    attemptedNotesLen = Math.max(attemptedNotesLen, sentNotes.length);
    void bundle.controller.submitReal(0, sentNotes).then((result) => {
      submitted = false;
      submitError = result.ok ? null : result.error;
      if (result.ok) {
        submittedNotesLen = Math.max(submittedNotesLen, sentNotes.length);
      }
      if (result.ok && sentNotes !== notes && view && canPress(view)) submit();
    });
  }

  function startPress() {
    pressed = true;
    holdKind = "dot";
    clearHoldTimer();
    holdTimer = setTimeout(() => {
      holdTimer = null;
      if (pressed) {
        holdKind = "dash";
        try {
          navigator.vibrate?.(18);
        } catch {}
      }
    }, dashThresholdMs);
    pressStart = performance.timeOrigin + performance.now();
    try {
      navigator.vibrate?.(15);
    } catch {}
  }

  function releasePress() {
    if (!pressed) {
      return;
    }
    pressed = false;
    clearHoldTimer();
    holdKind = "dot";
    const base = bundle?.inputStartClientMs() ?? pressStart;
    const inputWindow = view?.round?.inputWindow;
    const deadline = inputWindow
      ? base + inputWindow.endsAtServerMonoMs - inputWindow.startsAtServerMonoMs
      : Number.POSITIVE_INFINITY;
    notes = [
      ...notes,
      noteOf(pressStart, Math.min(performance.timeOrigin + performance.now(), deadline)),
    ];
    submit();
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
    startPress();
  }

  function up(event?: PointerEvent) {
    if (event && event.pointerId !== activePointer) return;
    if (!pressed) {
      return;
    }
    activePointer = null;
    keyboardPressed = false;
    event?.preventDefault();
    releasePress();
  }

  function cancel() {
    pressed = false;
    clearHoldTimer();
    holdKind = "dot";
    activePointer = null;
    keyboardPressed = false;
  }

  function finishAtDeadline() {
    let addedHeld = false;
    if (pressed) {
      pressed = false;
      clearHoldTimer();
      holdKind = "dot";
      activePointer = null;
      keyboardPressed = false;
      addedHeld = true;
      notes = [
        ...notes,
        noteOf(
          pressStart,
          (bundle?.inputStartClientMs() ?? pressStart) +
            (view?.round
              ? view.round.inputWindow.endsAtServerMonoMs -
                view.round.inputWindow.startsAtServerMonoMs
              : 0)
        ),
      ];
    }
    if (addedHeld || notes.length > submittedNotesLen) {
      submit(true);
    }
  }
</script>

<svelte:head><title>参加 | MorseRhythm</title></svelte:head>

<main class="phone" class:joined>
  {#if !joined}
    <form class="register" onsubmit={(e) => { e.preventDefault(); void join(); }}>
      {#if inAppBrowser && !inAppWarningDismissed}
        <div class="inapp-banner" role="alert">
          <p class="inapp-text">
            アプリ内ブラウザでは反応が途切れることがあります。右上のメニューから Safari / Chrome で開いてください
          </p>
          <button
            aria-label="警告を閉じる"
            class="inapp-close"
            onclick={() => (inAppWarningDismissed = true)}
            type="button"
          >
            ×
          </button>
        </div>
      {/if}
      <h1>MorseRhythm</h1>
      <label class="outline" for="name">ニックネーム</label>
      <input
        autocomplete="nickname"
        bind:value={name}
        disabled={joining}
        enterkeyhint="go"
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
          <button
            aria-checked={coreShape === candidate}
            aria-label={`中央 ${shapeNames[candidate]}`}
            class:selected={coreShape === candidate}
            disabled={joining}
            onclick={() => (coreShape = candidate)}
            role="radio"
            type="button"
          >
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
        <button
          type="button"
          class:pressed
          class:dash={pressed && holdKind === "dash"}
          class="press-face"
          onpointerdown={down}
          onpointerup={up}
          onpointercancel={cancel}
          onlostpointercapture={cancel}
          onblur={cancel}
          oncontextmenu={(e) => e.preventDefault()}
        >
          <span class="press-square">
            {#if pressed}
              <span class="hold-label">{holdKind === "dash" ? "━━ ツー" : "● トン"}</span>
            {:else}
              いま押す！
            {/if}
          </span>
        </button>
      {:else if scoreOverlay}
        <p class="score">{lastScore ?? "—"}</p>
      {:else}
        <div class="wait">
          {#if reason === "ended"}
            <p class="big">{resultText(view ?? ({} as GameView))}</p>
            <p class="total-score">{self?.totalScore ?? 0}点</p>
            <button class="exit" onclick={() => void exitRoom()} type="button">
              退出
            </button>
          {:else}
            <p class="big">{waitText(reason)}</p>
            {#if subtext}
              <p class="subtext">{subtext}</p>
            {/if}
            {#if reason === "wait" || reason === "rematch" || reason === "pending"}
              <p class="morse-legend">● トン（短押し）　━━ ツー（長押し）</p>
            {/if}
            {#if reason === "reconnecting"}
              <button class="reconnect" disabled={joining} onclick={reconnect} type="button">
                再接続
              </button>
            {/if}
          {/if}
        </div>
      {/if}
      {#if submitError}
        <p class="error">送信できません（{submitError}）</p>
      {:else if error}
        <p class="error">{error}</p>
      {/if}
    </section>
  {/if}
</main>

<style>
  :global(html, body, #app) {
    height: 100%;
    margin: 0;
    overflow: hidden;
    overscroll-behavior: none;
    background: var(--mr-bg);
  }
  .phone {
    box-sizing: border-box;
    width: 100%;
    max-width: 480px;
    height: 100dvh;
    margin: 0 auto;
    padding:
      max(12px, env(safe-area-inset-top))
      max(20px, env(safe-area-inset-right))
      max(12px, env(safe-area-inset-bottom))
      max(20px, env(safe-area-inset-left));
    overflow-y: auto;
    background: var(--mr-bg);
    color: var(--mr-ink);
    font-family: var(--mr-font);
    font-weight: var(--mr-font-weight);
    touch-action: manipulation;
  }
  .phone.joined {
    max-width: none;
    padding: 0;
    overflow: hidden;
    overscroll-behavior: none;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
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
  .register {
    width: 100%;
    align-items: center;
    overflow-y: auto;
    user-select: auto;
    -webkit-user-select: auto;
  }
  .register > * { flex-shrink: 0; }
  .inapp-banner {
    box-sizing: border-box;
    width: min(330px, 100%);
    display: flex;
    align-items: flex-start;
    gap: 8px;
    padding: 8px 10px;
    border: 2px solid var(--mr-hit);
    background: var(--mr-bg);
    color: var(--mr-ink);
  }
  .inapp-text {
    margin: 0;
    flex: 1;
    font-size: 12px;
    line-height: 1.45;
    text-align: left;
  }
  .inapp-close {
    flex-shrink: 0;
    width: 28px;
    height: 28px;
    padding: 0;
    border: 1px solid var(--mr-ink);
    background: transparent;
    color: var(--mr-ink);
    font: inherit;
    font-size: 16px;
    line-height: 1;
    display: grid;
    place-items: center;
    cursor: pointer;
  }
  .shape-label { margin: 0; font-size: 20px; }
  h1 { margin: 0 0 1dvh; font-size: 1.6rem; }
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
  .play {
    width: 100%;
    height: 100%;
    display: grid;
    place-items: center;
    position: relative;
    overflow: hidden;
    overscroll-behavior: none;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
  }
  .play .error {
    position: absolute;
    left: 16px;
    right: 16px;
    bottom: max(16px, env(safe-area-inset-bottom));
    text-align: center;
    pointer-events: none;
  }
  .press-face {
    position: relative;
    width: 100%;
    height: 100%;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--mr-ink);
    font: inherit;
    display: grid;
    place-items: center;
    cursor: pointer;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
    -webkit-tap-highlight-color: transparent;
  }
  .press-square {
    width: min(88vw, 46dvh);
    height: min(88vw, 46dvh);
    min-height: 40dvh;
    background: var(--mr-enemy);
    color: var(--mr-ink);
    display: grid;
    place-items: center;
    font-size: clamp(28px, 9.5vw, 40px);
    pointer-events: none;
    transition: transform 40ms ease-out;
  }
  .press-face.pressed .press-square {
    background: var(--mr-hit);
    color: var(--mr-bg);
    transform: scale(0.96);
  }
  .press-face.dash .press-square {
    outline: 4px solid var(--mr-ink);
    transform: scale(0.93);
  }
  .hold-label {
    font-size: clamp(28px, 9.5vw, 44px);
    font-weight: 900;
    letter-spacing: 0.04em;
    white-space: nowrap;
  }
  .wait {
    width: min(84vw, 44dvh);
    min-height: min(72vw, 38dvh);
    background: var(--mr-wait);
    color: var(--mr-bg);
    display: grid;
    place-items: center;
    align-content: center;
    gap: 12px;
    text-align: center;
    padding: 16px 10px;
    box-sizing: border-box;
  }
  .wait p { margin: 0; }
  .wait .big {
    font-size: 1.75rem;
    line-height: 1.25;
    color: var(--mr-bg);
  }
  .wait .subtext {
    font-size: 1rem;
    color: var(--mr-bg);
  }
  .wait .morse-legend {
    font-size: clamp(10.5px, 3vw, 13px);
    line-height: 1.4;
    color: var(--mr-bg);
    opacity: 0.85;
    white-space: nowrap;
    padding-top: 6px;
    border-top: 1px solid rgba(0, 0, 0, 0.2);
  }
  .wait .total-score {
    font-size: 1.5rem;
    color: var(--mr-bg);
  }
  .reconnect, .exit {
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
  .score { margin: 0; font-size: 96px; color: var(--mr-ink); }
</style>
