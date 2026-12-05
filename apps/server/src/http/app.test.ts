import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { createApp } from "./app.ts";

const SECRET_WORDS = /secret|password|token/iu;

const createdDirs: string[] = [];

function makeWebDist(): string {
  const dir = mkdtempSync(join(tmpdir(), "morse-web-"));
  createdDirs.push(dir);
  mkdirSync(join(dir, "assets"), { recursive: true });
  writeFileSync(join(dir, "index.html"), "<html><body>debug ui</body></html>");
  writeFileSync(join(dir, "assets", "app.js"), "console.log('app');");
  return dir;
}

function appWith(webDistPath: string, enableTestRoutes = false) {
  return createApp({
    enableTestRoutes,
    ports: { authorizeUpgrade: () => true },
    webDistPath,
  });
}

afterEach(() => {
  for (const dir of createdDirs.splice(0)) {
    rmSync(dir, { force: true, recursive: true });
  }
});

describe("HTTP 入口", () => {
  it("GET /healthz は200のJSONで、秘密を含まない", async () => {
    const response = await appWith("/nonexistent").request("/healthz");
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(body.status).toBe("ok");
    expect(Object.keys(body).sort()).toEqual(["status", "version"]);
    expect(JSON.stringify(body)).not.toMatch(SECRET_WORDS);
  });

  it("dist があるときだけ静的配信し、/ はindex.htmlを返す", async () => {
    const dir = makeWebDist();
    const app = appWith(dir);

    const root = await app.request("/");
    expect(root.status).toBe(200);
    expect(await root.text()).toContain("debug ui");

    const explicit = await app.request("/index.html");
    expect(explicit.status).toBe(200);

    const asset = await app.request("/assets/app.js");
    expect(asset.status).toBe(200);
    expect(await asset.text()).toContain("app");
  });

  it("dist が無いときは / が404でも起動できる", async () => {
    const app = appWith("/nonexistent-dir");

    const root = await app.request("/");
    expect(root.status).toBe(404);
    expect(await root.json()).toEqual({ error: "not_found" });
    expect((await app.request("/healthz")).status).toBe(200);
  });

  it("パストラバーサルと拡張子付き未知パスは404で、リポジトリのファイルを配信しない", async () => {
    const dir = makeWebDist();
    const app = appWith(dir);

    const paths = [
      "/../package.json",
      "/%2e%2e%2fpackage.json",
      "/assets/../../package.json",
      "/missing.txt",
      "/assets/missing.js",
    ];
    for (const path of paths) {
      // biome-ignore lint/performance/noAwaitInLoops: 各パスを順に検証する
      const response = await app.request(path, {
        headers: { accept: "text/html" },
      });
      expect(response.status, path).toBe(404);
      const body = await response.text();
      expect(body, path).not.toContain("morse-rhythm");
    }
  });

  it("拡張子なしGETでAcceptがHTMLのときだけindex.htmlを返す", async () => {
    const dir = makeWebDist();
    const app = appWith(dir);

    for (const path of ["/admin", "/join/ABC123", "/unknown-path"]) {
      // biome-ignore lint/performance/noAwaitInLoops: 各パスを順に検証する
      const response = await app.request(path, {
        headers: { accept: "text/html" },
      });
      expect(response.status, path).toBe(200);
      expect(await response.text(), path).toContain("debug ui");
    }

    const json = await app.request("/admin", {
      headers: { accept: "application/json" },
    });
    expect(json.status).toBe(404);
    expect(await json.text()).not.toContain("debug ui");
  });

  it("SPAフォールバックは/healthz・/dist無しに影響しない", async () => {
    const dir = makeWebDist();
    const app = appWith(dir);
    expect(
      (await app.request("/healthz", { headers: { accept: "text/html" } }))
        .status
    ).toBe(200);

    const empty = appWith("/nonexistent-dir");
    expect(
      (await empty.request("/admin", { headers: { accept: "text/html" } }))
        .status
    ).toBe(404);
  });

  it("ハンドラー内の例外はJSONの500で、内部情報を出さない", async () => {
    const app = appWith("/nonexistent", true);

    const response = await app.request("/__test/boom");
    const body = await response.text();

    expect(response.status).toBe(500);
    expect(JSON.parse(body)).toEqual({ error: "internal_error" });
    expect(body).not.toContain("boom");
    expect(body).not.toContain("Error");
  });
});
