import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // テストが0件のまま成功扱いにしない（L-00の検証基盤）。
    passWithNoTests: false,
    projects: ["packages/*", "apps/*", "./tests"],
  },
});
