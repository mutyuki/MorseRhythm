import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { serveStatic } from "@hono/node-server/serve-static";

const EXTENSION_PATTERN = /\/[^/]*\.[^/]+$/u;

export const NO_CACHE_CONTROL = "no-cache, no-store, must-revalidate";
export const IMMUTABLE_ASSET_CACHE_CONTROL =
  "public, max-age=31536000, immutable";

/** / と /index.html はキャッシュ無効、/assets/* は長期不変キャッシュにする。 */
export function createStaticCacheControlMiddleware() {
  return async (
    c: {
      req: { path: string };
      res: { status: number };
      header: (name: string, value: string) => void;
    },
    next: () => Promise<void>
  ) => {
    await next();
    if (c.res.status < 200 || c.res.status >= 300) {
      return;
    }
    const { path } = c.req;
    if (path.startsWith("/assets/")) {
      c.header("cache-control", IMMUTABLE_ASSET_CACHE_CONTROL);
    } else if (path === "/" || path === "/index.html") {
      c.header("cache-control", NO_CACHE_CONTROL);
    }
  };
}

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

/** SPAフォールバックの対象か。拡張子なしGET/HEADでAcceptがHTMLのときだけ許可する。 */
export function isSpaFallbackPath(
  path: string,
  method: string,
  accept: string
): boolean {
  if (method !== "GET" && method !== "HEAD") {
    return false;
  }
  if (path.includes("..") || path.includes("%2e%2e")) {
    return false;
  }
  if (EXTENSION_PATTERN.test(path)) {
    return false;
  }
  return accept.toLowerCase().includes("text/html");
}

/** dist/index.htmlを返すSPAフォールバック。distが無ければnull。 */
export function createSpaFallback(webDistPath: string) {
  const indexPath = join(webDistPath, "index.html");
  if (!existsSync(indexPath)) {
    return null;
  }
  const indexHtml = readFileSync(indexPath, "utf8");
  return async (
    c: {
      req: {
        path: string;
        method: string;
        header: (name: string) => string | undefined;
      };
      header: (name: string, value: string) => void;
      html: (body: string) => Response;
    },
    next: () => Promise<void>
  ) => {
    if (
      !isSpaFallbackPath(c.req.path, c.req.method, c.req.header("accept") ?? "")
    ) {
      await next();
      return;
    }
    c.header("cache-control", NO_CACHE_CONTROL);
    return c.html(indexHtml);
  };
}
