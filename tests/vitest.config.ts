import { defineConfig } from "vitest/config";

// ルートの packages/ apps/ とは別に、境界検査と型テストをまとめて実行する。
export default defineConfig({
  test: {
    typecheck: {
      enabled: true,
      include: ["types/**/*.test-d.ts"],
      tsconfig: "./tsconfig.json",
    },
  },
});
