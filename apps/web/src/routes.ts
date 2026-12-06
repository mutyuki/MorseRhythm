const TRAILING_SLASH = /\/+$/u;
const ROOM_CODE_PATTERN = /^[A-Za-z0-9_-]+$/u;

export type Route =
  | { readonly name: "home" }
  | { readonly name: "join"; readonly roomCode: string }
  | { readonly name: "admin" }
  | { readonly name: "notFound" };

/** 部屋コードを安全なデコード・NFKC・トリム・大文字化で正規化する。 */
export function normalizeRoomCode(raw: string): string {
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    decoded = raw;
  }
  return decoded.normalize("NFKC").trim().toUpperCase();
}

/** 依存を足さない最小ルータ。 */
export function parseRoute(pathname: string): Route {
  const normalized = pathname.replace(TRAILING_SLASH, "") || "/";
  if (normalized === "/") {
    return { name: "home" };
  }
  if (normalized === "/admin") {
    return { name: "admin" };
  }
  if (normalized === "/join") {
    return { name: "join", roomCode: "" };
  }
  if (normalized.startsWith("/join/")) {
    const raw = normalized.slice("/join/".length);
    if (raw.includes("/")) {
      return { name: "notFound" };
    }
    const roomCode = normalizeRoomCode(raw);
    if (ROOM_CODE_PATTERN.test(roomCode)) {
      return { name: "join", roomCode };
    }
    return { name: "notFound" };
  }
  return { name: "notFound" };
}
