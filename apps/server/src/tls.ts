import { readFileSync } from "node:fs";
import type { ServerOptions } from "node:https";
import { createServer } from "node:https";

export interface TlsFilePaths {
  readonly certPath: string;
  readonly keyPath: string;
}

export interface TlsServeConfig {
  readonly createServer: typeof createServer;
  readonly serverOptions: ServerOptions;
}

/** 環境変数から証明書と鍵のパスを読む。未設定なら null（HTTPのまま）。 */
export function tlsFilesFromEnv(
  env: NodeJS.ProcessEnv = process.env
): TlsFilePaths | null {
  const keyPath = env.TLS_KEY_PATH;
  const certPath = env.TLS_CERT_PATH;
  if (!(keyPath || certPath)) {
    return null;
  }
  if (!(keyPath && certPath)) {
    throw new Error("TLS_KEY_PATH と TLS_CERT_PATH は両方指定してください");
  }
  return { certPath, keyPath };
}

/** 自己署名証明書でHTTPS/WSSを起動するための設定。 */
export function createTlsServeConfig(files: TlsFilePaths): TlsServeConfig {
  return {
    createServer,
    serverOptions: {
      cert: readFileSync(files.certPath),
      key: readFileSync(files.keyPath),
    },
  };
}
