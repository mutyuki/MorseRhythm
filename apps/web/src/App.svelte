<script lang="ts">
  import { onMount } from "svelte";

  import AdminScreen from "./admin/AdminScreen.svelte";
  import { parseRoute, type Route } from "./routes.js";
  import HostScreen from "./screens/HostScreen.svelte";
  import JoinScreen from "./screens/JoinScreen.svelte";

  let route: Route = $state(parseRoute(location.pathname));

  onMount(() => {
    const update = () => {
      route = parseRoute(location.pathname);
    };
    window.addEventListener("popstate", update);
    return () => window.removeEventListener("popstate", update);
  });
</script>

<svelte:head>
  <title>MorseRhythm</title>
</svelte:head>

{#if route.name === "admin"}
  <AdminScreen />
{:else if route.name === "join"}
  <JoinScreen roomCode={route.roomCode} />
{:else if route.name === "home"}
  <HostScreen />
{:else}
  <section class="screen">
    <h1>MorseRhythm</h1>
    <p>ページが見つかりません。</p>
    <p><a href="/">ホームへ戻る</a></p>
  </section>
{/if}
