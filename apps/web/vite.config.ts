import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vite";

// 仮UIの起動入口。`pnpm dev:v2` からこの設定で起動する。
export default defineConfig({
  plugins: [svelte()],
  server: {
    host: "127.0.0.1",
    port: 5173,
  },
});
