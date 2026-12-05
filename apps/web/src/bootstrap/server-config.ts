/** 環境変数から接続先を受け取る。実値・資格はコードに含めない。 */
const env = import.meta.env as { readonly VITE_SERVER_ORIGIN?: string };

export const serverOrigin =
  env.VITE_SERVER_ORIGIN ??
  (typeof window === "undefined" ? "" : window.location.origin);

export const webSocketUrl = serverOrigin
  ? `${serverOrigin.replace(/^http/iu, "ws")}/ws`
  : "";
