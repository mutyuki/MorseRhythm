import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("./", import.meta.url));
const HTML_DIRECTIVE = /\{@html/u;
const IMAGE_ASSET = /\.(?:png|jpg|jpeg|webp|gif)/u;
const HEX_COLOR = /#[0-9a-fA-F]{3,8}\b/u;
const POLYGON_POINTS = /points="(?<points>[\d., -]+)"/gu;
const WHITESPACE = /\s+/u;

function files(): string[] {
  return readdirSync(root).filter(
    (name) => name.endsWith(".svelte") || name.endsWith(".css")
  );
}

describe("UI共通基盤の不変条件", () => {
  it("敵・味方・中央の三角形は頂点の重心を描画中心に合わせる", () => {
    for (const [file, centers] of [
      ["EnemyShape.svelte", [230]],
      ["PlayerShape.svelte", [30, 0, 0]],
    ] as const) {
      const source = readFileSync(join(root, file), "utf8");
      const polygons = [...source.matchAll(POLYGON_POINTS)].filter(
        (match) => match.groups?.points?.trim().split(WHITESPACE).length === 3
      );
      expect(polygons).toHaveLength(centers.length);
      polygons.forEach((match, index) => {
        const points = (match.groups?.points ?? "")
          .trim()
          .split(WHITESPACE)
          .map((point) => point.split(",").map(Number));
        for (const axis of [0, 1]) {
          expect(
            points.reduce((sum, point) => sum + (point[axis] ?? 0), 0) / 3
          ).toBeCloseTo(centers[index] ?? 0);
        }
      });
    }
  });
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
