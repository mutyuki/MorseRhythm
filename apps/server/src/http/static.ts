import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { serveStatic } from "@hono/node-server/serve-static";

/**
 * 仮UIのビルド成果物だけを配信する。存在しなければ配信しない。
 * リポジトリ直下や `..` を含むパスは root 外として 404 になる。
 */
export function defaultWebDistPath(): string {
  return fileURLToPath(new URL("../../../web/dist/", import.meta.url));
}

export function createStaticMiddleware(webDistPath: string) {
  if (!existsSync(webDistPath)) {
    return null;
  }
  return serveStatic({
    rewriteRequestPath: (path) => path,
    root: webDistPath,
  });
}

export function staticRootExists(webDistPath: string): boolean {
  return existsSync(join(webDistPath, "index.html"));
}
