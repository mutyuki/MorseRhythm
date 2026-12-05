import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const root = new URL("./", import.meta.url).pathname;
const HTML_DIRECTIVE = /\{@html/u;
const IMAGE_ASSET = /\.(?:png|jpg|jpeg|webp|gif)/u;
const HEX_COLOR = /#[0-9a-fA-F]{3,8}\b/u;

function files(): string[] {
  return readdirSync(root).filter(
    (name) => name.endsWith(".svelte") || name.endsWith(".css")
  );
}

describe("UI共通基盤の不変条件", () => {
  it("画像・{@html}・トークン以外の16進色を含まない", () => {
    for (const file of files()) {
      const source = readFileSync(join(root, file), "utf8");
      expect(source, file).not.toMatch(HTML_DIRECTIVE);
      expect(source, file).not.toMatch(IMAGE_ASSET);
      if (file === "tokens.css") {
        continue;
      }
      expect(source, file).not.toMatch(HEX_COLOR);
    }
  });

  it("色トークンがui.mdの確定値と一致する", () => {
    const tokens = readFileSync(join(root, "tokens.css"), "utf8").toLowerCase();
    for (const value of [
      "#000000",
      "#ffffff",
      "#ea1f66",
      "#07e3e2",
      "#fff01e",
      "#e3abbe",
      "#00e676",
      "#ff3b30",
      "rgba(255, 255, 255, 0.9)",
    ]) {
      expect(tokens).toContain(value);
    }
  });
});
