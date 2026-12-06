<script lang="ts">
  import { onMount } from "svelte";

  import AdminScreen from "./admin/AdminScreen.svelte";
  import { normalizeRoomCode, parseRoute, type Route } from "./routes.js";
  import HostScreen from "./screens/HostScreen.svelte";
  import JoinScreen from "./screens/JoinScreen.svelte";

  const ROOM_CODE_PATTERN = /^[A-Za-z0-9_-]{1,12}$/u;

  let route: Route = $state(parseRoute(location.pathname));
  let manualCode = $state("");
  let codeError = $state<string | null>(null);

  onMount(() => {
    const update = () => {
      route = parseRoute(location.pathname);
    };
    window.addEventListener("popstate", update);
    return () => window.removeEventListener("popstate", update);
  });

  function submitRoomCode(event: SubmitEvent) {
    event.preventDefault();
    const normalized = normalizeRoomCode(manualCode);
    if (!ROOM_CODE_PATTERN.test(normalized)) {
      codeError = "英数字の部屋コード（1〜12文字）を入力してください";
      return;
    }
    codeError = null;
    const nextPath = `/join/${encodeURIComponent(normalized)}`;
    history.pushState(null, "", nextPath);
    route = parseRoute(location.pathname);
  }
</script>

<svelte:head>
  <title>MorseRhythm</title>
</svelte:head>

{#if route.name === "admin"}
  <AdminScreen />
{:else if route.name === "join" && route.roomCode !== ""}
  <JoinScreen roomCode={route.roomCode} />
{:else if route.name === "join"}
  <main class="screen">
    <h1 class="title">MorseRhythm</h1>
    <p class="desc">会場の参加用QRコードを読み取るか、部屋コードを入力してください。</p>
    <form class="code-form" onsubmit={submitRoomCode}>
      <label class="code-label" for="room-code-input">部屋コード</label>
      <input
        id="room-code-input"
        class="code-input"
        type="text"
        autocomplete="off"
        autocapitalize="characters"
        maxlength="12"
        placeholder="例: PLAY01"
        bind:value={manualCode}
      />
      {#if codeError}
        <p class="code-error" role="alert">{codeError}</p>
      {/if}
      <button class="code-submit" type="submit">参加画面へ</button>
    </form>
  </main>
{:else if route.name === "home"}
  <HostScreen />
{:else}
  <section class="screen">
    <h1 class="title">MorseRhythm</h1>
    <p class="desc">ページが見つかりません。</p>
    <p class="desc">参加用のQRコードを読み直してください。</p>
    <a class="join-link" href="/join">参加ページへ</a>
  </section>
{/if}

<style>
  .screen {
    min-height: 100dvh;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 16px;
    padding: 24px;
    box-sizing: border-box;
    text-align: center;
    background: var(--mr-bg);
    color: var(--mr-ink);
  }
  .title {
    margin: 0;
    font-size: 32px;
    letter-spacing: 0.06em;
  }
  .desc {
    margin: 0;
    max-width: 360px;
    font-size: 16px;
    line-height: 1.5;
    color: rgba(255, 255, 255, 0.85);
  }
  .code-form {
    display: flex;
    flex-direction: column;
    gap: 12px;
    width: min(320px, 100%);
    margin-top: 8px;
  }
  .code-label {
    text-align: left;
    font-size: 14px;
    color: var(--mr-player);
  }
  .code-input {
    padding: 14px 16px;
    border-radius: 14px;
    border: 2px solid var(--mr-line);
    background: rgba(255, 255, 255, 0.08);
    color: var(--mr-ink);
    font-size: 20px;
    font-weight: 900;
    letter-spacing: 0.1em;
    text-align: center;
    text-transform: uppercase;
  }
  .code-error {
    margin: 0;
    font-size: 14px;
    color: var(--mr-judge-miss);
  }
  .code-submit,
  .join-link {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 14px 24px;
    border-radius: var(--mr-radius-button);
    border: 0;
    background: var(--mr-player);
    color: var(--mr-bg);
    font-size: 18px;
    font-weight: 900;
    text-decoration: none;
    cursor: pointer;
  }
</style>
